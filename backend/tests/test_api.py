"""Exercise the HTTP boundary with a real database and independent cookie jars."""

import json
import os
import secrets
import subprocess
from collections import Counter
from contextlib import contextmanager
from datetime import datetime
from hashlib import sha256
from importlib.util import find_spec
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend import catalog
from backend.auth import COOKIE, LIFETIME
from backend.catalog import ART, CATEGORIES, CONCEPT_COUNT, GALLERY_SIZE
from backend.db import make_engine
from backend.main import API, MAX_PROFILE, create_app
from backend.operations import VERSION


@pytest.fixture()
def site(tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text("<html><head></head><body>Test</body></html>")
    monkeypatch.setenv("TD_COOKIE_SECURE", "true")
    monkeypatch.setenv("TD_ALLOW_REGISTRATION", "true")
    monkeypatch.setenv("TD_ACTIVITY_LOGS", "false")
    monkeypatch.delenv("TD_REDIS_URL", raising=False)
    return tmp_path


def browser(engine, site, host):
    return TestClient(
        create_app(engine, static_dir=site),
        base_url="https://tastedna.test",
        headers={"X-TasteDNA": "1"},
        client=(host, 5000),
    )


@contextmanager
def accounts(engine):
    # HTTP handlers commit their own transactions. Clean up only this test's rows.
    host = "test_" + uuid4().hex
    users = [
        {"username": "Test_" + uuid4().hex[:20], "password": secrets.token_urlsafe(24)}
        for _ in range(2)
    ]
    try:
        yield host, users
    finally:
        with engine.begin() as conn:
            conn.execute(
                text("DELETE FROM users WHERE username = ANY(:names)"),
                {"names": [u["username"].lower() for u in users]},
            )
            conn.execute(
                text("DELETE FROM auth_limits WHERE bucket=:bucket"),
                {"bucket": sha256(host.encode()).hexdigest()},
            )


@pytest.fixture()
def clients(engine, site):
    with accounts(engine) as (host, users):
        yield lambda: browser(engine, site, host), users, host


@pytest.fixture()
def data():
    return {
        "draft": {"seed": 42, "cats": ["photo"], "votes": []},
        "done": {
            "seed": 123,
            "cats": ["fashion"],
            "votes": [{"a": "f3992", "b": "f4419", "choice": "a"}] * 20,
        },
        "boards": [{"id": "main", "name": "", "ids": ["a4108"]}],
        "hidden": ["f13795"],
        "history": [
            {
                "at": None,
                "kind": "previous",
                "effective": 20,
                "target": [0.5] * 8,
                "ids": ["f4419"],
                "cats": ["fashion"],
            }
        ],
    }


def error(response, status, reason):
    assert response.status_code == status
    assert response.json() == {"detail": reason}


def authenticate(client, credentials, *, login=False):
    route = "/login" if login else "/register"
    response = client.post(API + route, json=credentials)
    assert response.status_code == (200 if login else 201)
    user = response.json()["user"]
    assert user == {
        "id": str(UUID(user["id"])),
        "username": credentials["username"].lower(),
    }
    client.headers["X-Profile-Owner"] = user["id"]
    return user


def upload(client, data, revision=0):
    return client.put(
        API + "/profile", json={"expected_revision": revision, "data": data}
    )


def test_frontend_capabilities_and_health(clients, monkeypatch):
    connect, _, _ = clients
    with connect() as client:
        page = client.get("/")
        assert page.headers["cache-control"] == "no-cache"
        assert '<meta name="tastedna-server" content="sync">' in page.text
        assert client.get("/index.html").text == page.text
        health = client.get(API + "/health")
        assert health.headers["cache-control"] == "no-store"
        assert health.headers["x-content-type-options"] == "nosniff"
        report = health.json()
        assert report["status"] == "ok" and report["images"] == GALLERY_SIZE
        assert report["categories"] == Counter(item["cat"] for item in ART)
        assert client.get("/api/openapi.json").json()["info"]["version"] == VERSION
        assert (
            report["pgvector"] and not report["activity"] and not report["thumbnails"]
        )
        # The right total alone must not hide a partially updated domain index.
        expected = catalog.CATEGORY_COUNTS.copy()
        expected["photo"] -= 1
        expected["art"] += 1
        monkeypatch.setattr(catalog, "CATEGORY_COUNTS", expected)
        error(client.get(API + "/health"), 503, "catalog_not_ready")


def test_sessions_rotate_revoke_and_expire(clients, engine):
    connect, users, _ = clients
    with connect() as client:
        assert client.get(API + "/session").json() == {"user": None}
        error(client.get(API + "/profile"), 401, "login_required")
        user = authenticate(client, users[0])
        token = client.cookies[COOKIE]
        cookie = next(c for c in client.cookies.jar if c.name == COOKIE)
        assert cookie.secure and cookie.path == API
        assert cookie.has_nonstandard_attr("HttpOnly")
        assert cookie.get_nonstandard_attr("SameSite").lower() == "lax"
        assert client.get(API + "/session").json() == {"user": user}
        with engine.connect() as conn:
            row = conn.execute(
                text("""
                SELECT password_hash,token_hash FROM users JOIN account_sessions
                ON users.id=account_sessions.user_id WHERE users.id=:uid
            """),
                {"uid": UUID(user["id"])},
            ).one()
            assert row.password_hash.startswith("$argon2")
            assert row.token_hash == sha256(token.encode()).digest()
        normalized = users[0] | {"username": user["username"]}
        error(client.post(API + "/register", json=normalized), 409, "username_taken")
        error(client.post(API + "/login", json=users[1]), 401, "invalid_login")
        wrong = normalized | {"password": users[1]["password"]}
        error(client.post(API + "/login", json=wrong), 401, "invalid_login")
        assert client.get(API + "/session").json() == {"user": user}
        login = client.post(API + "/login", json=normalized)
        assert login.json() == {"user": user}
        assert f"Max-Age={LIFETIME}" in login.headers["set-cookie"]
        current = client.cookies[COOKIE]
        assert current != token
        stale = {"Cookie": f"{COOKIE}={token}"}
        assert client.get(API + "/session", headers=stale).json() == {"user": None}
        error(
            client.post(API + "/logout", headers={"X-Profile-Owner": str(uuid4())}),
            403,
            "account_changed",
        )
        assert client.get(API + "/session").json() == {"user": user}
        assert client.post(API + "/logout").status_code == 204
        assert COOKIE not in client.cookies
        revoked = {"Cookie": f"{COOKIE}={current}"}
        error(client.get(API + "/profile", headers=revoked), 401, "login_required")
        authenticate(client, users[0], login=True)
        with engine.begin() as conn:
            conn.execute(
                text("UPDATE account_sessions SET expires_at=now() WHERE user_id=:uid"),
                {"uid": UUID(user["id"])},
            )
        error(client.get(API + "/profile"), 401, "login_required")


def test_registration_switch_and_failed_attempts_count(clients, engine, monkeypatch):
    connect, users, host = clients
    monkeypatch.setenv("TD_ALLOW_REGISTRATION", "false")
    with connect() as client:
        error(client.post(API + "/register", json=users[0]), 403, "registration_closed")
        with engine.begin() as conn:
            conn.execute(
                text("""
                INSERT INTO auth_limits(bucket,hits,resets_at)
                VALUES (:bucket,23,now()+interval '1 minute')
            """),
                {"bucket": sha256(host.encode()).hexdigest()},
            )
        error(client.post(API + "/login", json=users[0]), 401, "invalid_login")
        rejected = client.post(API + "/login", json=users[1])
        error(rejected, 429, "too_many_attempts")
        assert rejected.headers["Retry-After"] == "60"


def test_request_guards_and_generic_validation_errors(clients):
    connect, users, _ = clients
    with connect() as client:
        bad = users[0] | {"username": "!!"}
        error(client.post(API + "/register", json=bad), 422, "invalid_input")
        error(client.post(API + "/login", content="{}"), 415, "json_required")
        headers = {"Content-Type": "application/json"}
        error(
            client.post(API + "/login", content="{", headers=headers),
            422,
            "invalid_input",
        )
        error(
            client.post(
                API + "/login",
                content=iter([b"a" * 9000, b"b" * 9000]),
                headers=headers,
            ),
            413,
            "too_large",
        )
        for size in ("-1", "invalid", str(MAX_PROFILE + 129)):
            error(
                client.put(API + "/profile", json={}, headers={"Content-Length": size}),
                413,
                "too_large",
            )
        error(
            client.post(API + "/logout", headers={"Sec-Fetch-Site": "cross-site"}),
            403,
            "same_origin_required",
        )
        del client.headers["X-TasteDNA"]
        error(client.post(API + "/logout"), 403, "same_origin_required")
        error(
            client.post(API + "/register", json=users[0]), 403, "same_origin_required"
        )


def test_profile_bound_counts_utf8_and_leaves_room_for_export(
    clients, data, monkeypatch
):
    # Exercise the export-size check separately from the transport's body limit.
    data["boards"].append(
        {
            "id": "trip",
            "name": "旅行",
            "ids": [],
            "recipe": {
                "axes": [100] * 8,
                "cat": "",
                "diversity": 0,
                "ids": ["f3992"],
                "pinned": [],
            },
        }
    )
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    connect, users, _ = clients
    with connect() as client:
        authenticate(client, users[0])
        monkeypatch.setattr("backend.main.MAX_PROFILE", len(raw) + 79)
        error(upload(client, data), 413, "too_large")
        assert client.get(API + "/profile").json()["revision"] == 0
        monkeypatch.setattr("backend.main.MAX_PROFILE", len(raw) + 80)
        assert upload(client, data).json()["data"] == data


def test_two_devices_restore_and_conflict_without_overwrite(clients, data):
    recipe = {
        "axes": [0, 1, 2, 3, 4, 5, 6, 100],
        "cat": "photo",
        "diversity": 23,
        "ids": ["p11927", "f4419"],
        "pinned": ["f4419"],
    }
    data["boards"].append(
        {
            "id": "studio",
            "name": "旅行",
            "ids": [],
            "recipe": recipe,
        }
    )
    connect, users, _ = clients
    with connect() as first, connect() as second:
        user = authenticate(first, users[0])
        assert authenticate(second, users[0], login=True) == user
        empty = {
            "revision": 0,
            "updated_at": None,
            "data": None,
            "target": None,
            "positive": [],
        }
        assert second.get(API + "/profile").json() == empty
        saved = upload(first, data)
        assert saved.status_code == 200
        profile = saved.json()
        assert profile["revision"] == 1 and profile["data"] == data
        assert datetime.fromisoformat(profile["updated_at"]).tzinfo is not None
        assert len(profile["target"]) == 8 and profile["positive"] == ["f3992", "a4108"]
        changed = data | {"history": []}
        error(upload(second, changed), 409, "revision_conflict")
        assert second.get(API + "/profile").json() == profile
        error(
            upload(second, changed | {"friendCode": "private"}, 1), 422, "invalid_input"
        )
        error(
            upload(second, changed | {"hidden": ["unknown"]}, 1), 422, "invalid_input"
        )
        error(
            upload(
                second,
                changed
                | {
                    "boards": [
                        data["boards"][0],
                        data["boards"][1] | {"recipe": recipe | {"pinned": ["a4108"]}},
                    ]
                },
                1,
            ),
            422,
            "invalid_input",
        )
        assert first.get(API + "/profile").json() == profile
        updated = upload(second, changed, 1).json()
        assert updated["revision"] == 2 and updated["data"] == changed
        assert first.get(API + "/profile").json() == updated
        other = authenticate(first, users[1])
        assert first.get(API + "/profile").json() == empty
        # The cookie changed in another tab while the first tab still has the old owner's data.
        first.headers["X-Profile-Owner"] = user["id"]
        error(first.get(API + "/profile"), 403, "account_changed")
        error(upload(first, data), 403, "account_changed")
        error(
            first.post(API + "/recommendations", json={"revision": 2}),
            403,
            "account_changed",
        )
        del first.headers["X-Profile-Owner"]
        error(first.get(API + "/profile"), 403, "account_changed")
        first.headers["X-Profile-Owner"] = other["id"]
        assert first.get(API + "/profile").json() == empty
        assert second.get(API + "/profile").json() == updated


def test_public_semantic_and_visual_search(clients):
    connect, _, _ = clients
    with connect() as client:
        params = {"concepts": ["beach", "sunset"], "category": "photo", "limit": 3}
        rows = client.post(API + "/search", json=params).json()["items"]
        assert len({r["id"] for r in rows}) == 3
        assert rows[0]["score"] >= rows[1]["score"] >= rows[2]["score"]
        broad = client.post(API + "/search", json={"limit": GALLERY_SIZE}).json()[
            "items"
        ]
        assert {row["id"] for row in broad} == {art["id"] for art in ART}
        end = client.post(API + "/search", json={"offset": GALLERY_SIZE - 3}).json()[
            "items"
        ]
        assert end == broad[-3:]
        assert all(
            r["cat"] == "photo" and not {"embedding", "axes"}.intersection(r)
            for r in rows
        )
        similar = client.post(
            API + "/search", json={"image_id": "f3992", "limit": GALLERY_SIZE}
        ).json()["items"]
        assert len(similar) == GALLERY_SIZE - 1 and "f3992" not in {
            r["id"] for r in similar
        }
        error(
            client.post(API + "/search", json={"concepts": ["unknown"]}),
            422,
            "invalid_search",
        )
        for bad in (
            {"weight": 1.2},
            {"limit": GALLERY_SIZE + 1},
            {"offset": GALLERY_SIZE + 1},
            {"category": "music"},
            {"concepts": ["sunset"] * (CONCEPT_COUNT + 1)},
            {"image": "private"},
        ):
            error(client.post(API + "/search", json=bad), 422, "invalid_input")


@pytest.mark.parametrize("activity", [False, True])
def test_personalization_and_opt_in_events(
    activity, clients, data, engine, monkeypatch
):
    monkeypatch.setenv("TD_ACTIVITY_LOGS", str(activity))
    connect, users, _ = clients
    with connect() as client:
        uid = UUID(authenticate(client, users[0])["id"])
        assert client.get(API + "/health").json()["activity"] is activity
        assert upload(client, data).status_code == 200
        route = API + "/recommendations"
        event_route = API + "/interactions"
        params = {"revision": 1, "limit": GALLERY_SIZE}
        error(client.post(route, json={"revision": 2}), 409, "revision_conflict")
        error(client.post(route, json=params | {"diversity": 2}), 422, "invalid_input")
        error(
            client.post(route, json=params | {"limit": GALLERY_SIZE + 1}),
            422,
            "invalid_input",
        )
        default = client.post(route, json=params).json()
        assert default["revision"] == 1 and default["recommendation_id"] is None
        ids = [r["id"] for r in default["items"]]
        assert len(set(ids)) == GALLERY_SIZE - 4
        assert set(ids).isdisjoint({"a4108", "f13795", "f3992", "f4419"})
        consent = client.post(route, json=params | {"record": True}).json()
        assert consent["items"] == default["items"]
        log_id = consent["recommendation_id"]
        with engine.connect() as conn:
            logs = conn.execute(
                text("SELECT id,image_ids FROM recommendation_logs WHERE user_id=:uid"),
                {"uid": uid},
            ).all()
        event = {
            "recommendation_id": log_id or str(uuid4()),
            "image_id": ids[0],
            "action": "open",
        }
        if not activity:
            assert log_id is None and not logs
            error(client.post(event_route, json=event), 404, "logging_disabled")
            return
        assert logs == [(UUID(log_id), ids)]
        for action in ("open", "open", "save"):
            assert (
                client.post(event_route, json=event | {"action": action}).status_code
                == 204
            )
        error(
            client.post(event_route, json=event | {"image_id": "a4108"}),
            404,
            "recommendation_not_found",
        )
        authenticate(client, users[1])
        error(client.post(event_route, json=event), 404, "recommendation_not_found")
        with engine.connect() as conn:
            events = conn.execute(
                text("""
                SELECT user_id,image_id,action FROM interactions
                WHERE recommendation_id=:id ORDER BY action
            """),
                {"id": UUID(log_id)},
            ).all()
            assert events == [(uid, ids[0], "open"), (uid, ids[0], "save")]


def test_history_limit_retires_old_events(clients, data, engine, monkeypatch):
    monkeypatch.setenv("TD_ACTIVITY_LOGS", "true")
    connect, users, _ = clients
    with connect() as client:
        uid = UUID(authenticate(client, users[0])["id"])
        assert upload(client, data).status_code == 200
        # Seed old rows without computing a hundred separate recommendations.
        old = [uuid4() for _ in range(100)]
        with engine.begin() as conn:
            conn.execute(
                text("""
                INSERT INTO recommendation_logs
                    (id,user_id,revision,image_ids,diversity,created_at)
                VALUES (:id,:uid,1,ARRAY['p6676'],0.2,now()-:age * interval '1 minute')
                """),
                [{"id": i, "uid": uid, "age": age} for age, i in enumerate(old, 1)],
            )
        event = {
            "recommendation_id": str(old[-1]),
            "image_id": "p6676",
            "action": "save",
        }
        assert client.post(API + "/interactions", json=event).status_code == 204
        latest = client.post(
            API + "/recommendations", json={"revision": 1, "record": True}
        ).json()
        with engine.connect() as conn:
            remaining = conn.scalars(
                text("SELECT id FROM recommendation_logs WHERE user_id=:uid"),
                {"uid": uid},
            )
            assert set(remaining) == {*old[:-1], UUID(latest["recommendation_id"])}
            assert not conn.scalar(
                text("SELECT count(*) FROM interactions WHERE user_id=:uid"),
                {"uid": uid},
            )


def test_restore_after_server_and_postgres_restart(site, data):
    # Only ever restart a throwaway cluster created here, never TD_TEST_DATABASE_URL.
    spec = find_spec("pgserver")
    if not spec or not spec.origin or getattr(os, "geteuid", lambda: -1)() == 0:
        pytest.skip("Requires a local pgserver wheel and an unprivileged account")
    from scripts.test_postgres import temporary_postgres

    ctl = Path(spec.origin).parent / "pginstall" / "bin" / "pg_ctl"
    with temporary_postgres() as url:
        db = make_engine(url)
        try:
            with accounts(db) as (host, users):
                with browser(db, site, host) as first:
                    user = authenticate(first, users[0])
                    saved = upload(first, data)
                    assert saved.status_code == 200
                with db.connect() as conn:
                    cluster = Path(conn.scalar(text("SHOW data_directory")))
                db.dispose()
                subprocess.run(
                    [
                        ctl,
                        "-D",
                        cluster,
                        "-m",
                        "fast",
                        "-w",
                        "-l",
                        cluster.parent / "server.log",
                        "restart",
                    ],
                    check=True,
                    stdout=subprocess.DEVNULL,
                )
                with browser(db, site, host) as fresh:
                    assert authenticate(fresh, users[0], login=True) == user
                    assert fresh.get(API + "/profile").json() == saved.json()
        finally:
            db.dispose()


def test_manage_sessions_only_affects_current_account(clients, engine):
    connect, users, _ = clients
    with connect() as first, connect() as second, connect() as other:
        route = API + "/sessions"
        revoke = route + "/revoke-others"
        error(first.get(route), 401, "login_required")
        user = authenticate(first, users[0])
        authenticate(second, users[0], login=True)
        other_user = authenticate(other, users[1])
        assert first.get(route).json() == {"active": 2}
        assert other.get(route).json() == {"active": 1}
        old = {"X-Profile-Owner": other_user["id"]}
        error(first.get(route, headers=old), 403, "account_changed")
        error(first.post(revoke, json={}, headers=old), 403, "account_changed")
        error(
            first.post(revoke, json={"owner": other_user["id"]}), 422, "invalid_input"
        )
        with engine.begin() as conn:
            conn.execute(
                text("""
                INSERT INTO account_sessions (token_hash,user_id,expires_at)
                VALUES (:digest,:uid,now()-interval '2 hours')
            """),
                {"digest": secrets.token_bytes(32), "uid": UUID(user["id"])},
            )
        assert first.get(route).json() == {"active": 2}
        assert first.post(revoke, json={}).json() == {"active": 1, "revoked": 1}
        assert first.post(revoke, json={}).json() == {"active": 1, "revoked": 0}
        assert first.get(API + "/session").json() == {"user": user}
        error(second.get(route), 401, "login_required")
        assert other.get(route).json() == {"active": 1}


def test_password_change_requires_current_password_and_revokes_all(clients, data):
    connect, users, _ = clients
    route = API + "/password"
    old, new = users[0]["password"], secrets.token_urlsafe(20)
    params = {"current_password": old, "new_password": new}
    with connect() as first, connect() as second:
        user = authenticate(first, users[0])
        authenticate(second, users[0], login=True)
        upload(first, data)
        error(
            first.post(route, json=params, headers={"X-Profile-Owner": str(uuid4())}),
            403,
            "account_changed",
        )
        error(
            first.post(route, json=params | {"new_password": "short"}),
            422,
            "invalid_input",
        )
        error(
            first.post(route, json=params | {"new_password": old}),
            422,
            "unchanged_password",
        )
        error(
            first.post(route, json=params | {"current_password": new}),
            403,
            "invalid_password",
        )
        assert first.get(API + "/sessions").json() == {"active": 2}
        response = first.post(route, json=params)
        assert response.status_code == 204 and COOKIE not in first.cookies
        error(first.get(API + "/profile"), 401, "login_required")
        error(second.get(API + "/profile"), 401, "login_required")
        error(second.post(API + "/login", json=users[0]), 401, "invalid_login")
        assert authenticate(first, users[0] | {"password": new}, login=True) == user
        assert first.get(API + "/profile").json()["data"] == data


def test_erase_profile_purges_logs_and_rejects_stale_devices(
    clients, data, engine, monkeypatch
):
    monkeypatch.setenv("TD_ACTIVITY_LOGS", "true")
    connect, users, _ = clients
    route = API + "/profile"
    feed = API + "/recommendations"
    event = API + "/interactions"
    with connect() as first, connect() as second, connect() as other:
        user = authenticate(first, users[0])
        authenticate(second, users[0], login=True)
        authenticate(other, users[1])
        data["boards"][0].update(
            {
                "note": "旅行🌅",
                "tags": ["旅行", "光影"],
                "template": "free",
                "layout": [[1, 8400, 0, 1600, 10000, 4]],
            }
        )
        initial = upload(first, data).json()
        assert initial["data"] == data
        assert upload(other, data).json()["data"] == data
        recommendation = first.post(feed, json={"record": True, "revision": 1}).json()
        payload = {
            "recommendation_id": recommendation["recommendation_id"],
            "image_id": recommendation["items"][0]["id"],
            "action": "save",
        }
        assert first.post(event, json=payload).status_code == 204
        assert second.get(API + "/activity").json()["saved_lists"] == 1
        params = {"current_password": users[0]["password"], "expected_revision": 1}

        def erase(**kw):
            return first.request("DELETE", route, json=params | kw)

        error(erase(current_password=users[1]["password"]), 403, "invalid_password")
        error(erase(expected_revision=True), 422, "invalid_input")
        error(erase(expected_revision=0), 409, "revision_conflict")
        error(
            first.request(
                "DELETE", route, json=params, headers={"X-Profile-Owner": str(uuid4())}
            ),
            403,
            "account_changed",
        )
        assert second.get(route).json() == initial
        expected = {
            "revision": 2,
            "data": None,
            "updated_at": None,
            "target": None,
            "positive": [],
        }
        assert erase().json() == expected
        assert second.get(API + "/activity").json()["recorded"] == 0
        assert second.get(route).json() == expected
        assert other.get(route).json()["data"] == data
        assert first.get(API + "/session").json() == {"user": user}
        error(erase(expected_revision=2), 404, "profile_not_found")
        error(second.post(event, json=payload), 404, "recommendation_not_found")
        for old_revision in (0, 1):
            error(upload(second, data, old_revision), 409, "revision_conflict")
        for stale in (1, 2):
            error(
                second.post(feed, json={"record": True, "revision": stale}),
                409,
                "revision_conflict",
            )
        with engine.connect() as conn:
            for table in (
                "user_profiles",
                "preferences",
                "test_sessions",
                "profile_snapshots",
                "collections",
                "collection_items",
                "recommendation_logs",
                "interactions",
            ):
                assert (
                    conn.scalar(
                        text(f"SELECT count(*) FROM {table} WHERE user_id=:uid"),
                        {"uid": UUID(user["id"])},
                    )
                    == 0
                )
        assert upload(first, data, 2).json()["revision"] == 3
        error(erase(), 409, "revision_conflict")
        error(upload(second, data, 1), 409, "revision_conflict")
        assert first.get(route).json()["revision"] == 3


def test_password_and_erase_are_rate_limited(clients, engine):
    connect, users, host = clients
    with connect() as client:
        authenticate(client, users[0])
        with engine.begin() as conn:
            conn.execute(
                text("UPDATE auth_limits SET hits=24 WHERE bucket=:key"),
                {"key": sha256(host.encode()).hexdigest()},
            )
        current = {"current_password": users[0]["password"]}
        error(
            client.post(
                API + "/password", json=current | {"new_password": users[1]["password"]}
            ),
            429,
            "too_many_attempts",
        )
        error(
            client.request(
                "DELETE", API + "/profile", json=current | {"expected_revision": 0}
            ),
            429,
            "too_many_attempts",
        )


def test_activity_requires_enabled_server_session_and_matching_owner(
    clients, monkeypatch
):
    connect, users, _ = clients
    route = API + "/activity"
    with connect() as client:
        authenticate(client, users[0])
        error(client.get(route), 404, "logging_disabled")
    monkeypatch.setenv("TD_ACTIVITY_LOGS", "true")
    with connect() as client:
        error(client.get(route), 401, "login_required")
        authenticate(client, users[0], login=True)
        error(
            client.get(route, headers={"X-Profile-Owner": str(uuid4())}),
            403,
            "account_changed",
        )
        for version in ["0", "-1", "9223372036854775808", "1.5", "abc"]:
            error(client.get(route, params={"revision": version}), 422, "invalid_input")
        response = client.get(route)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert response.json() == {
            "revision": None,
            "recorded": 0,
            "nonempty": 0,
            "opened_lists": 0,
            "saved_lists": 0,
            "ranks": [],
        }
        del client.headers["X-Profile-Owner"]
        error(client.get(route), 403, "account_changed")


def test_activity_counts_top_ten_once_per_list_and_respects_versions(
    clients, data, monkeypatch
):
    monkeypatch.setenv("TD_ACTIVITY_LOGS", "true")
    connect, users, _ = clients
    route = API + "/activity"
    with connect() as first, connect() as other:
        authenticate(first, users[0])
        authenticate(other, users[1])
        assert upload(first, data).status_code == 200
        assert upload(other, data).status_code == 200

        def log(client, size, version, events):
            r = client.post(
                API + "/recommendations",
                json={"revision": version, "record": True, "limit": size},
            )
            assert r.status_code == 200
            rec = r.json()
            for n, action in events:
                body = {
                    "recommendation_id": rec["recommendation_id"],
                    "image_id": rec["items"][n - 1]["id"],
                    "action": action,
                }
                assert client.post(API + "/interactions", json=body).status_code == 204

        log(
            first,
            12,
            1,
            [
                (1, "open"),
                (1, "open"),
                (1, "save"),
                (3, "open"),
                (10, "save"),
                (11, "open"),
                (11, "save"),
            ],
        )
        log(first, 12, 1, [(11, "open"), (12, "save")])
        log(other, 1, 1, [(1, "save")])
        # No opt-in on this request. Do not count it.
        assert (
            first.post(API + "/recommendations", json={"revision": 1}).json()[
                "recommendation_id"
            ]
            is None
        )
        assert upload(first, data, revision=1).status_code == 200
        log(first, 2, 2, [(2, "save")])
        error(first.get(route + "?revision=1"), 409, "revision_conflict")
        scoped = first.get(route + "?revision=2").json()
        assert scoped == {
            "revision": 2,
            "recorded": 1,
            "nonempty": 1,
            "opened_lists": 0,
            "saved_lists": 1,
            "ranks": [
                {"rank": 1, "returned": 1, "opened": 0, "saved": 0},
                {"rank": 2, "returned": 1, "opened": 0, "saved": 1},
            ],
        }
        report = first.get(route).json()
        assert report == {
            "revision": None,
            "recorded": 3,
            "nonempty": 3,
            "opened_lists": 1,
            "saved_lists": 2,
            "ranks": [
                {
                    "rank": n,
                    "returned": 3 if n <= 2 else 2,
                    "opened": int(n in (1, 3)),
                    "saved": int(n in (1, 2, 10)),
                }
                for n in range(1, 11)
            ],
        }
        assert first.get(route).json() == report
        assert other.get(route).json()["ranks"] == [
            {"rank": 1, "returned": 1, "opened": 0, "saved": 1}
        ]


def test_activity_excludes_empty_list_from_rates_and_limits_before_filter(
    conn, user_id, other_id
):
    from backend.activity_report import summary

    conn.execute(
        text("UPDATE users SET profile_revision=2 WHERE id=:uid"), {"uid": user_id}
    )
    rows = [
        {
            "id": uuid4(),
            "uid": user_id,
            "age": i,
            "rev": 1 if i == 1 else 2,
            "cards": [] if i == 0 else ["p6676"],
        }
        for i in range(101)
    ]
    rows.append(
        {
            "id": uuid4(),
            "uid": other_id,
            "age": 0,
            "rev": 2,
            "cards": ["a4108", "p6676"],
        }
    )
    conn.execute(
        text("""
            INSERT INTO recommendation_logs (id,user_id,revision,image_ids,diversity,created_at)
            VALUES (:id,:uid,:rev,:cards,0.35,now()-:age * interval '1 minute')
    """),
        rows,
    )
    assert summary(conn, user_id, None) == {
        "revision": None,
        "recorded": 100,
        "nonempty": 99,
        "opened_lists": 0,
        "saved_lists": 0,
        "ranks": [{"rank": 1, "returned": 99, "opened": 0, "saved": 0}],
    }
    assert summary(conn, user_id, 2)["recorded"] == 99
    assert summary(conn, user_id, 2)["nonempty"] == 98
    conn.execute(
        text(
            "DELETE FROM recommendation_logs WHERE user_id=:uid AND cardinality(image_ids)>0"
        ),
        {"uid": user_id},
    )
    assert summary(conn, user_id, None) == {
        "revision": None,
        "recorded": 1,
        "nonempty": 0,
        "opened_lists": 0,
        "saved_lists": 0,
        "ranks": [],
    }


def test_book_sync_is_atomic_and_can_be_cleared_by_another_device(clients, data, book):
    connect, users, _ = clients
    data["boards"].append(
        {
            "id": "trip",
            "name": "旅行",
            "ids": ["a4108", "p11927", "f13795"],
            "book": book,
        }
    )
    data["shortlist"] = ["f4009", "a4108"]
    with connect() as first, connect() as second:
        authenticate(first, users[0])
        authenticate(second, users[0], login=True)
        saved = upload(first, data)
        assert saved.status_code == 200
        assert saved.json()["data"] == data
        assert second.get(API + "/profile").json() == saved.json()
        error(upload(second, data), 409, "revision_conflict")

        book["captions"]["a4108"] = "Not a page"
        error(upload(second, data, 1), 422, "invalid_input")
        assert first.get(API + "/profile").json() == saved.json()
        del data["boards"][1]["book"]
        del data["shortlist"]
        cleared = upload(second, data, 1).json()
        assert cleared["data"] == data
        assert cleared["target"] == saved.json()["target"]
        assert first.get(API + "/profile").json() == cleared


def test_project_board_sync_and_recommendations(clients, data, book):
    connect, users, _ = clients
    with connect() as first, connect() as second:
        authenticate(first, users[0])
        authenticate(second, users[0], login=True)

        def recommendations(revision):
            return second.post(
                API + "/recommendations",
                json={"revision": revision, "limit": GALLERY_SIZE},
            ).json()["items"]

        baseline = upload(first, data).json()
        original = recommendations(1)
        board = {
            "id": "trip",
            "name": "旅行",
            "ids": ["a4108", "p11927", "f13795"],
            "book": book,
            "projectOnly": True,
        }
        data["boards"].append(board)
        saved = upload(first, data, 1).json()
        assert saved["data"] == data
        assert second.get(API + "/profile").json() == saved
        assert saved["positive"] == baseline["positive"]
        assert saved["target"] == baseline["target"]
        assert recommendations(2) == original
        ids = {row["id"] for row in original}
        # An unhidden project photo is eligible, hidden and saved photos are excluded.
        assert "p11927" in ids and ids.isdisjoint({"f13795", "a4108"})

        board["projectOnly"] = False
        active = upload(second, data, 2).json()
        del board["projectOnly"]
        assert active["data"] == data
        assert active["positive"] == [*baseline["positive"], "p11927"]
        assert active["target"] != baseline["target"]
        assert "p11927" not in {row["id"] for row in recommendations(3)}
        assert first.get(API + "/profile").json() == active

        board["projectOnly"] = True
        restored = upload(first, data, 3).json()
        assert restored["data"] == data
        assert restored["positive"] == baseline["positive"]
        assert restored["target"] == baseline["target"]
        assert recommendations(4) == original


def test_expanded_domains_sync_and_filter_across_devices(clients, data):
    connect, users, _ = clients
    samples = {item["cat"]: item["id"] for item in ART}
    with connect() as first, connect() as second:
        authenticate(first, users[0])
        authenticate(second, users[0], login=True)
        legacy = upload(first, data).json()
        assert second.get(API + "/profile").json() == legacy

        data["done"]["cats"] = list(CATEGORIES)
        data["draft"] = {
            "seed": 90,
            "cats": list(CATEGORIES),
            "votes": [
                {"a": key, "b": "f3992", "choice": "a"}
                for key in samples.values()
                if key != "f3992"
            ],
        }
        data["history"].append(
            {
                **data["history"][0],
                "kind": "test",
                "at": 123,
                "cats": list(CATEGORIES),
                "ids": list(samples.values()),
            }
        )
        data["boards"].append(
            {"id": "all", "name": "八个领域", "ids": list(samples.values())}
        )
        saved = upload(second, data, 1).json()
        assert saved["data"] == data
        assert saved["revision"] == 2
        assert first.get(API + "/profile").json() == saved
        error(upload(first, legacy["data"], 1), 409, "revision_conflict")
        for category in CATEGORIES:
            opts = {"category": category, "limit": GALLERY_SIZE}
            found = first.post(API + "/search", json=opts).json()["items"]
            expected = {item["id"] for item in ART if item["cat"] == category}
            assert {item["id"] for item in found} == expected
            results = first.post(
                API + "/recommendations", json={**opts, "revision": 2}
            ).json()["items"]
            excluded = {*samples.values(), "a4108", "f3992", "f4419", "f13795"}
            assert {item["id"] for item in results} == expected - excluded
            assert all(item["cat"] == category for item in results)

        data["draft"]["cats"][-1] = "music"
        error(upload(second, data, 2), 422, "invalid_input")
        assert first.get(API + "/profile").json() == saved


def test_portfolio_is_private_profile_data_and_never_feedback(clients, data):
    connect, users, _ = clients
    section = {"title": "清晨", "ids": ["f4009", "a4108"]}
    portfolio = {
        "title": "旅途",
        "name": "",
        "bio": "",
        "layout": "story",
        "paper": "sand",
        "sections": [section],
    }
    with connect() as first, connect() as second:
        authenticate(first, users[0])
        authenticate(second, users[0], login=True)
        data["showcase"] = {
            "featured": ["f4009"],
            "name": "画中人",
            "bio": "策展",
            "folios": [{"id": "folio-123", "value": portfolio}],
        }
        saved = upload(first, data).json()
        assert saved["data"] == data
        assert second.get(API + "/profile").json() == saved
        portfolio["sections"].append(section)
        error(upload(second, data, 1), 422, "invalid_input")
        portfolio["sections"].pop()
        portfolio["title"] = "🌻" * 19
        error(upload(first, data, 1), 422, "invalid_input")
        assert second.get(API + "/profile").json() == saved
        del data["showcase"]
        restored = upload(second, data, 1).json()
        assert restored["data"] == data
        assert saved["target"] == restored["target"]
        assert saved["positive"] == restored["positive"]


def test_calendar_roundtrip_validation_conflicts_and_independent_taste(clients, data):
    connect, users, _ = clients
    with connect() as first, connect() as second:
        authenticate(first, users[0])
        authenticate(second, users[0], login=True)
        original = upload(first, data).json()
        item = {"day": "2024-02-29", "id": "a4108", "note": "湖边的光 🌅"}
        data["calendar"] = [item]
        saved = upload(first, data, 1).json()
        assert saved["data"] == data
        assert second.get(API + "/profile").json() == saved
        assert saved["target"] == original["target"]
        assert saved["positive"] == original["positive"]
        error(upload(second, data, 1), 409, "revision_conflict")
        for invalid in [
            [item, item],
            [{**item, "day": "2025-02-29"}],
            [{**item, "day": "2026-13-01"}],
            [{**item, "day": "1899-12-31"}],
            [{**item, "id": "unknown"}],
            [{**item, "note": "🌻" * 51}],
            [{**item, "note": "x\ny"}],
            [{**item, "email": "no"}],
        ]:
            error(upload(second, {**data, "calendar": invalid}, 2), 422, "invalid_input")
        assert first.get(API + "/profile").json() == saved
        del data["calendar"]
        assert upload(second, data, 2).json()["data"] == original["data"]


def test_folio_versions_survive_sync_without_changing_taste(clients, data):
    connect, users, _ = clients
    original = {
        "title": "清晨",
        "name": "",
        "bio": "",
        "paper": "ink",
        "layout": "grid",
        "sections": [{"title": "薄雾", "ids": ["p11927"]}],
    }
    edited = {
        **original,
        "sections": [
            {"title": "光", "ids": ["f4009"]},
            {"title": "影", "ids": ["f4419", "a4108"]},
        ],
        "layout": "mosaic",
        "coverStyle": "bleed",
        "cover": "f4419",
        "frames": {
            "f4009": {"x": 0, "y": 100, "zoom": 100, "span": 1},
            "f4419": {"x": 100, "y": 0, "zoom": 250, "span": 2},
        },
    }
    saved = {
        "id": "folio-7",
        "updatedAt": 8_640_000_000_000_000,
        "value": edited,
        "versions": [
            {
                "at": i,
                "value": {
                    **edited,
                    "title": f"旧稿 {i}",
                    "layout": "spread" if i % 2 else "cover",
                    "coverStyle": "inset" if i % 2 else "type",
                },
            }
            for i in range(7, 0, -1)
        ] + [{"at": 0, "value": original}],
    }
    with connect() as first, connect() as second, connect() as other:
        authenticate(first, users[0])
        authenticate(second, users[0], login=True)
        authenticate(other, users[1])
        base = upload(first, data).json()
        data["showcase"] = {"featured": [], "name": "", "bio": "", "folios": [saved]}
        synced = upload(second, data, 1).json()
        assert synced["data"] == data
        assert synced["target"] == base["target"]
        assert synced["positive"] == base["positive"]
        assert first.get(API + "/profile").json() == synced
        assert other.get(API + "/profile").json()["data"] is None
        error(upload(first, data, 1), 409, "revision_conflict")
        for patch in (
            {"versions": saved["versions"] + [{"at": 0, "value": original}]},
            {"versions": [{"at": 0, "value": {**original, "cover": "f4419"}}]},
            {"value": {**edited, "frames": {"__proto__": edited["frames"]["f4009"]}}},
            {"updatedAt": True},
        ):
            data["showcase"]["folios"] = [{**saved, **patch}]
            error(upload(second, data, 2), 422, "invalid_input")
        assert first.get(API + "/profile").json() == synced
        # Restoring an old version must not merge in newer cover or crop settings.
        restored = {
            **saved,
            "value": original,
            "updatedAt": 9,
            "versions": [{"at": 8, "value": edited}],
        }
        data["showcase"]["folios"] = [restored]
        assert upload(first, data, 2).json()["data"] == data
        assert second.get(API + "/profile").json()["data"] == data


def test_separate_studio_vault_cas_ownership_rollback_and_clear(clients):
    connect, users, _ = clients
    route = API + "/studio"
    with connect() as a, connect() as b, connect() as other:
        error(a.get(route), 401, "login_required")
        user = authenticate(a, users[0])
        authenticate(b, users[0], login=True)
        authenticate(other, users[1])
        assert a.get(route).json()["revision"] == 0
        canvas = {"title": "Cover", "bg": "#ffffff", "paper": "portrait",
                  "layout": "grid", "layers": []}
        shelf = {"active": "p", "list": [{"key": "p", "doc": canvas, "at": 1}]}
        payload = {"data": shelf, "expected_revision": 0}
        first = a.put(route, json=payload)
        assert first.status_code == 200 and first.json()["revision"] == 1
        assert first.headers["cache-control"] == "no-store"
        assert b.get(route).json()["current"] == shelf
        assert other.get(route).json()["current"] is None
        error(other.get(route, headers={"X-Profile-Owner": user["id"]}), 403, "account_changed")
        error(b.put(route, json=payload), 409, "revision_conflict")
        payload["expected_revision"] = 1
        assert b.put(route, json=payload).json()["revision"] == 1
        canvas["title"] = "Updated"
        result = b.put(route, json=payload).json()
        assert result["revision"] == 2 and result["previous"] == first.json()["current"]
        assert a.get(route).json()["current"] == shelf
        canvas["layers"] = [{"kind": "image", "id": "unlisted"}]
        error(b.put(route, json=payload), 422, "invalid_input")
        erase = {"current_password": users[0]["password"], "expected_revision": 2}
        error(a.request("DELETE", route, json={**erase, "current_password": "wrong-password"}),
              403, "invalid_password")
        cleared = a.request("DELETE", route, json=erase).json()
        assert cleared["revision"] == 3
        assert cleared["current"] is None and cleared["previous"] is None
        error(b.put(route, json={"expected_revision": 2, "data": first.json()["current"]}),
              409, "revision_conflict")
        assert other.get(route).json()["revision"] == 0


def test_community_member_boundary_and_shared_edit(clients):
    connect, users, _ = clients
    url = API + "/community"
    with connect() as a, connect() as b:
        error(a.get(url), 401, "login_required")
        u = authenticate(a, users[0])
        authenticate(b, users[1])
        error(b.get(url, headers={"X-Profile-Owner": u["id"]}), 403, "account_changed")
        profile = dict(action="profile", alias="Coast", bio="", visible=True, revision=0)
        me = a.post(url, json=profile)
        assert me.status_code == 200 and me.headers["cache-control"] == "no-store"
        assert u["id"] not in me.text and u["username"] not in me.text
        peer = b.post(url, json={**profile, "alias": "Dawn"}).json()["me"]
        images = ["f3992","f4419","f13795"]
        bad = dict(action="create", title="Gallery", theme="forms", picks=images, visible=False)
        error(b.post(url, json={**bad, "picks": images*2}), 422, "invalid_input")
        key = a.post(url, json=bad).json()["rooms"][0]["id"]
        assert not any(r["id"] == key for r in b.get(url).json()["rooms"])
        change = dict(action="edit", room=key, picks=images[::-1], revision=1)
        error(b.post(url, json=change), 404, "not_found")
        a.post(url, json=dict(action="visibility", visible=True, room=key, revision=1)).raise_for_status()
        a.post(url, json=dict(action="editor", member=peer["handle"], add=True,
                              room=key, revision=2)).raise_for_status()
        updated = b.post(url, json={**change, "revision": 3}).json()
        assert next(r for r in updated["rooms"] if r["id"] == key)["picks"] == images[::-1]
        error(a.post(url, json=change), 409, "revision_conflict")
        a.post(url, json=dict(action="block", member=peer["handle"], add=True)).raise_for_status()
        assert not any(r["id"] == key for r in b.get(url).json()["rooms"])
