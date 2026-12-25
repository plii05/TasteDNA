"""Process-local, bounded metrics. Never retain URLs, account IDs, or request bodies."""
import json
import os
from pathlib import Path
from threading import Lock
from time import monotonic
from uuid import uuid4

from fastapi import APIRouter
from starlette.datastructures import MutableHeaders

RELEASE = json.loads((Path(__file__).resolve().parents[1] / "lib/release.json").read_bytes())
API = RELEASE["api"]
VERSION = RELEASE["version"]


def production():
    mode = os.getenv("TD_MODE", "development")
    if mode not in {"development", "production"}:
        raise RuntimeError("TD_MODE must be development or production")
    if mode == "production" and os.getenv("TD_COOKIE_SECURE", "").lower() != "true":
        raise RuntimeError("Production requires HTTPS and TD_COOKIE_SECURE=true")
    return mode == "production"


class Counters:
    def __init__(self):
        self.lock = Lock()
        self.started = monotonic()
        self.active = 0
        self.total = 0
        self.statuses = {"2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0, "other": 0}
        self.buckets = {"lt100": 0, "lt500": 0, "lt2000": 0, "ge2000": 0}

    def start(self):
        with self.lock:
            self.active += 1

    def finish(self, status, elapsed):
        key = str(status // 100) + "xx"
        bucket = next((f"lt{ms}" for ms in (100, 500, 2000) if elapsed < ms), "ge2000")
        with self.lock:
            self.active -= 1
            self.total += 1
            self.statuses[key if key in self.statuses else "other"] += 1
            self.buckets[bucket] += 1

    def snapshot(self):
        with self.lock:
            return dict(uptime_seconds=int(monotonic() - self.started), active=self.active,
                        completed=self.total, http=self.statuses.copy(), latency_ms=self.buckets.copy())


class ResponsePolicy:
    def __init__(self, app, counters):
        self.app = app
        self.counters = counters

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope.get("path", "")
        api = path.startswith(API + "/")
        track = self.counters is not None and api and path not in {API + "/" + key for key in ("health","live","metrics","version")}
        request_id, start, status = uuid4().hex, monotonic(), 500
        if track:
            self.counters.start()

        async def respond(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                headers = MutableHeaders(scope=message)
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Referrer-Policy"] = "no-referrer"
                headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
                headers["Content-Security-Policy"] = "object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
                if api:
                    headers["X-Request-ID"] = request_id
                    headers["X-TasteDNA-Version"] = VERSION
                    if not path.startswith(API + "/thumbnails/") or status >= 400:
                        headers["Cache-Control"] = "no-store"
                if path in ("/taste-sw.js", "/offline-list.json", "/offline-shell.html"):
                    headers["Cache-Control"] = "no-cache"
            await send(message)

        try:
            await self.app(scope, receive, respond)
        finally:
            if track:
                self.counters.finish(status, (monotonic() - start) * 1000)


def attach(app, metrics=False):
    counters = Counters()
    router = APIRouter(prefix=API, tags=["operations"])

    @router.get("/version")
    def version():
        return RELEASE

    @router.get("/live")
    def live():
        return {"status": "alive"}

    if metrics:
        @router.get("/metrics")
        def totals():
            return counters.snapshot()

    app.include_router(router)
    app.add_middleware(ResponsePolicy, counters=counters if metrics else None)
