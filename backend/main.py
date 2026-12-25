"""TasteDNA self-hosted API and same-origin static frontend."""

import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import OperationalError
from starlette.concurrency import run_in_threadpool

from . import activity_report, advisor, auth, catalog, creative_ai, media, vision
from . import studio, studio_store, community
from .operations import API, VERSION, attach, production
from .db import initialize, make_engine
from .profiles import (
    ProfileData,
    ProfileNotFound,
    RevisionConflict,
    delete_profile,
    read_profile,
    write_profile,
)

ROOT = Path(__file__).resolve().parents[1]
MAX_PROFILE = 4 * 1024 * 1024


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Update(Input):
    expected_revision: int = Field(ge=0, le=2**63 - 2)
    data: ProfileData


class EraseProfile(auth.ConfirmPassword):
    expected_revision: int = Field(strict=True, ge=0, le=2**63 - 2)


class Search(Input):
    concepts: list[Annotated[str, Field(max_length=64)]] = Field(
        default_factory=list, max_length=catalog.CONCEPT_COUNT
    )
    image_id: str | None = Field(None, max_length=64)
    category: catalog.Category | None = None
    weight: float | None = Field(None, ge=0, le=1)
    limit: int = Field(24, ge=1, le=catalog.GALLERY_SIZE)
    offset: int = Field(0, ge=0, le=catalog.GALLERY_SIZE)


class Recommendation(Input):
    record: bool = False
    revision: int = Field(ge=1, le=2**63 - 1)
    diversity: float = Field(0.35, ge=0, le=1)
    category: catalog.Category | None = None
    limit: int = Field(24, ge=1, le=catalog.GALLERY_SIZE)


class Event(Input):
    recommendation_id: UUID = Field(strict=False)
    image_id: str = Field(pattern="^[a-z][0-9]{1,10}$")
    action: Literal["open", "save"]


def create_app(
    engine: Engine | None = None, *, static_dir: Path = ROOT / "out"
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app):
        db = engine if engine is not None else make_engine()
        app.state.db = db
        try:
            await run_in_threadpool(initialize, db)
            yield
        finally:
            if engine is None:
                db.dispose()

    live_mode = production()
    app = FastAPI(
        title="TasteDNA",
        version=VERSION,
        lifespan=lifespan,
        redoc_url=None,
        docs_url=None if live_mode else "/api/docs",
        openapi_url=None if live_mode else "/api/openapi.json",
        swagger_ui_oauth2_redirect_url=None,
    )
    activity = os.getenv("TD_ACTIVITY_LOGS", "false").lower() == "true"

    advisor_settings = advisor.settings()
    vision_settings = vision.settings()
    vision_cache = vision.ReportCache()

    @app.middleware("http")
    async def guard(request: Request, call_next):
        if request.url.path.startswith(API + "/") and request.method not in {
            "GET",
            "HEAD",
        }:
            # No cross-origin CORS access. Require a custom header even for logout.
            if (
                request.headers.get("x-tastedna") != "1"
                or request.headers.get("sec-fetch-site") == "cross-site"
            ):
                return JSONResponse({"detail": "same_origin_required"}, status_code=403)
            maximum = (
                MAX_PROFILE + 128
                if request.method == "PUT" and request.url.path == API + "/profile"
                else 16 * 1024
            )
            if request.method == "POST" and request.url.path == API + "/advisor":
                maximum = advisor.MAX_BODY
            if request.method == "POST" and request.url.path == API + "/vision":
                maximum = vision.MAX_BODY
            if request.method == "PUT" and request.url.path == API + "/studio":
                maximum = studio.MAX_BYTES + 128
            size = request.headers.get("content-length")
            if size and (len(size) > 10 or not size.isdecimal() or int(size) > maximum):
                return JSONResponse({"detail": "too_large"}, status_code=413)
            if (
                request.url.path != API + "/logout"
                and request.headers.get("content-type", "")
                .split(";")[0]
                .strip()
                .lower()
                != "application/json"
            ):
                return JSONResponse({"detail": "json_required"}, status_code=415)
            # Bound chunked requests as well as declared sizes before parsing JSON.
            body = bytearray()
            async for chunk in request.stream():
                if len(body) + len(chunk) > maximum:
                    return JSONResponse({"detail": "too_large"}, status_code=413)
                body.extend(chunk)
            request._body = bytes(body)
        return await call_next(request)

    attach(app, metrics=os.getenv("TD_METRICS", "false").lower() == "true")

    @app.exception_handler(RequestValidationError)
    async def invalid_input(request, exc):
        # In particular, don't echo password or profile values on invalid input.
        return JSONResponse({"detail": "invalid_input"}, status_code=422)

    @app.exception_handler(OperationalError)
    async def unavailable(request, exc):
        return JSONResponse({"detail": "database_unavailable"}, status_code=503)

    @app.get(API + "/health")
    def health():
        with app.state.db.connect() as conn:
            counts, version = conn.execute(
                text("""
                SELECT json_object_agg(category, total),
                       (SELECT extversion FROM pg_extension WHERE extname='vector')
                FROM (
                    SELECT i.category, count(*) AS total
                    FROM image_embeddings e JOIN images i ON i.id=e.image_id
                    WHERE i.active AND e.model_version=:model
                    GROUP BY i.category
                ) AS available
            """),
                {"model": catalog.MODEL_VERSION},
            ).one()
            if not version or counts != catalog.CATEGORY_COUNTS:
                raise HTTPException(503, "catalog_not_ready")
            return {
                "status": "ok",
                "version": VERSION,
                "images": sum(counts.values()),
                "categories": counts,
                "pgvector": version,
                "thumbnails": media.enabled(),
                "activity": activity,
            }

    @app.post(API + "/register", status_code=201)
    def register(credentials: auth.Credentials, request: Request, response: Response):
        return auth.authenticate(
            app.state.db, credentials, request, response, register=True
        )

    @app.post(API + "/login")
    def login(credentials: auth.Credentials, request: Request, response: Response):
        return auth.authenticate(
            app.state.db, credentials, request, response, register=False
        )

    @app.get(API + "/session")
    def session(request: Request):
        with app.state.db.connect() as conn:
            return {"user": auth.session_user(conn, request)}

    @app.get(API + "/sessions")
    def sessions(request: Request):
        with app.state.db.connect() as conn:
            return auth.active_sessions(conn, request)

    @app.post(API + "/sessions/revoke-others")
    def revoke_others(payload: Input, request: Request):
        with app.state.db.begin() as conn:
            return auth.revoke_others(conn, request)

    @app.post(API + "/password", status_code=204)
    def change_password(
        payload: auth.PasswordChange, request: Request, response: Response
    ):
        auth.change_password(app.state.db, request, payload)
        response.delete_cookie(auth.COOKIE, path=API, httponly=True, samesite="lax")

    @app.post(API + "/logout", status_code=204)
    def logout(request: Request, response: Response):
        with app.state.db.begin() as conn:
            auth.require_user(conn, request, lock=True)
            auth.revoke(conn, request)
        response.delete_cookie(auth.COOKIE, path=API, httponly=True, samesite="lax")

    @app.get(API + "/community")
    def community_view(request: Request):
        with app.state.db.begin() as conn:
            user = auth.require_user(conn, request, lock=True)
            conn.execute(text("SELECT pg_advisory_xact_lock_shared(804021148)"))
            return community.snapshot(conn, user["id"])

    @app.post(API + "/community")
    def community_action(payload: community.Action, request: Request):
        with app.state.db.begin() as conn:
            user = auth.require_user(conn, request, lock=True)
            conn.execute(text("SELECT pg_advisory_xact_lock(804021148)"))
            community.update(conn, user["id"], payload)
            return community.snapshot(conn, user["id"])

    @app.get(API + "/studio")
    def read_studio(request: Request):
        with app.state.db.begin() as conn:
            user = auth.require_user(conn, request, lock=True)
            return studio_store.read(conn, user["id"])

    @app.put(API + "/studio")
    def write_studio(payload: studio.Update, request: Request):
        with app.state.db.begin() as conn:
            user = auth.require_user(conn, request, lock=True)
            return studio_store.mutate(conn, user["id"], payload.expected_revision, payload.data)

    @app.delete(API + "/studio")
    def clear_studio(payload: EraseProfile, request: Request):
        with auth.confirmed_account(app.state.db, request, payload) as (conn, uid):
            return studio_store.mutate(conn, uid, payload.expected_revision, None)

    @app.get(API + "/profile")
    def profile(request: Request):
        with app.state.db.connect() as conn:
            user = auth.require_user(conn, request)
            return read_profile(conn, user["id"])

    @app.delete(API + "/profile")
    def erase(payload: EraseProfile, request: Request):
        with auth.confirmed_account(app.state.db, request, payload) as (conn, uid):
            try:
                return delete_profile(conn, uid, payload.expected_revision)
            except ProfileNotFound:
                raise HTTPException(404, "profile_not_found") from None
            except RevisionConflict:
                raise HTTPException(409, "revision_conflict") from None

    @app.put(API + "/profile")
    def save(payload: Update, request: Request):
        with app.state.db.begin() as conn:
            user = auth.require_user(conn, request, lock=True)
            try:
                # Preserve room for the browser's backup envelope on download.
                size = len(payload.data.model_dump_json(exclude_defaults=True).encode())
                if size + 80 > MAX_PROFILE:
                    raise HTTPException(413, "too_large")
                return write_profile(
                    conn, user["id"], payload.expected_revision, payload.data
                )
            except RevisionConflict:
                raise HTTPException(409, "revision_conflict") from None

    @app.post(API + "/advisor")
    def photo_critique(payload: advisor.Submission, request: Request):
        return advisor.critique(app.state.db, request, payload, advisor_settings)

    @app.post(API + "/design-plans")
    def create_designs(payload: creative_ai.Brief, request: Request):
        return vision.design_plans(app.state.db, request, payload, vision_settings)

    @app.post(API + "/vision")
    def multimodal_analysis(payload: vision.Submission, request: Request):
        return vision.analyze(app.state.db, request, payload, vision_settings, vision_cache)

    @app.post(API + "/search")
    def search(payload: Search):
        with app.state.db.connect() as conn:
            try:
                return {"items": catalog.search(conn, **payload.model_dump())}
            except ValueError:
                raise HTTPException(422, "invalid_search") from None

    @app.post(API + "/recommendations")
    def recommendations(payload: Recommendation, request: Request):
        with app.state.db.begin() as conn:
            user = auth.require_user(conn, request, lock=True)
            stored = read_profile(conn, user["id"])
            if stored["data"] is None or stored["revision"] != payload.revision:
                raise HTTPException(409, "revision_conflict")
            data = stored["data"]
            seen = {
                i
                for row in (data["done"] or {}).get("votes", [])
                for i in (row["a"], row["b"])
            }
            omit = seen.union(data["hidden"], stored["positive"])
            cards = catalog.recommend(
                conn,
                target=stored["target"],
                positive=stored["positive"],
                exclude=sorted(omit),
                category=payload.category,
                diversity=payload.diversity,
                limit=payload.limit,
            )
            log_id = None
            if activity and payload.record:
                log_id = uuid4()
                conn.execute(
                    text("""
                    INSERT INTO recommendation_logs(id,user_id,revision,image_ids,diversity)
                    VALUES (:id,:uid,:rev,:ids,:diversity)
                """),
                    {
                        "id": log_id,
                        "uid": user["id"],
                        "rev": payload.revision,
                        "ids": [x["id"] for x in cards],
                        "diversity": payload.diversity,
                    },
                )
                conn.execute(
                    text("""
                    DELETE FROM recommendation_logs WHERE id IN (
                       SELECT id FROM recommendation_logs WHERE user_id=:uid ORDER BY created_at DESC OFFSET 100
                    )
                """),
                    {"uid": user["id"]},
                )
            return {
                "items": cards,
                "revision": payload.revision,
                "recommendation_id": log_id,
            }

    @app.get(API + "/activity")
    def read_activity(
        request: Request,
        revision: Annotated[int | None, Query(ge=1, le=2**63 - 1)] = None,
    ):
        """Aggregate the signed-in user's opted-in lists, never impression data."""
        with app.state.db.connect() as conn:
            user = auth.require_user(conn, request)
            if not activity:
                raise HTTPException(404, "logging_disabled")
            try:
                return activity_report.summary(conn, user["id"], revision)
            except RevisionConflict:
                raise HTTPException(409, "revision_conflict") from None

    @app.post(API + "/interactions", status_code=204)
    def interaction(payload: Event, request: Request):
        if not activity:
            raise HTTPException(404, "logging_disabled")
        with app.state.db.begin() as conn:
            user = auth.require_user(conn, request, lock=True)
            args = {**payload.model_dump(), "uid": user["id"]}
            hit = conn.scalar(
                text("""
                SELECT id FROM recommendation_logs WHERE id=:recommendation_id
                AND user_id=:uid AND :image_id = ANY(image_ids) FOR KEY SHARE
            """),
                args,
            )
            if not hit:
                raise HTTPException(404, "recommendation_not_found")
            conn.execute(
                text("""
                INSERT INTO interactions(user_id,recommendation_id,image_id,action)
                VALUES (:uid,:recommendation_id,:image_id,:action) ON CONFLICT DO NOTHING
            """),
                args,
            )

    app.include_router(media.router)

    @app.get("/", response_class=HTMLResponse, include_in_schema=False)
    @app.get("/index.html", response_class=HTMLResponse, include_in_schema=False)
    def home():
        page = static_dir / "index.html"
        if not page.is_file():
            raise HTTPException(503, "build_frontend_first")
        content = page.read_text(encoding="utf-8")
        flags = (
            "sync"
            + (" thumbnails" if media.enabled() else "")
            + (" activity" if activity else "")
            + (" advisor" if advisor_settings else "")
            + (" vision-" + vision_settings.provider if vision_settings else "")
        )
        marker = f'<meta name="tastedna-server" content="{flags}">'
        return HTMLResponse(
            content.replace("</head>", marker + "</head>", 1),
            headers={"Cache-Control": "no-cache"},
        )

    if static_dir.is_dir():
        app.mount("/", StaticFiles(directory=static_dir), name="frontend")
    return app


app = create_app()
