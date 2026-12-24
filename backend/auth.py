"""Same-origin, revocable sessions. No external identity provider required."""

import os
import secrets
from contextlib import contextmanager
from hashlib import sha256
from hmac import compare_digest
from threading import BoundedSemaphore
from uuid import uuid4

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from sqlalchemy import text
from sqlalchemy.engine import Connection, Engine

COOKIE = "td_session"
LIFETIME = 7 * 24 * 60 * 60
HASHER = PasswordHasher(parallelism=1)
SLOTS = BoundedSemaphore(3)
DUMMY_HASH = HASHER.hash(secrets.token_urlsafe(24))


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(pattern=r"^[a-zA-Z0-9_]{3,32}$")
    password: SecretStr = Field(min_length=10, max_length=128)


class ConfirmPassword(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: SecretStr = Field(min_length=10, max_length=128)


class PasswordChange(ConfirmPassword):
    new_password: SecretStr = Field(min_length=10, max_length=128)


def _digest(token: str) -> bytes:
    return sha256(token.encode()).digest()


def _check_limit(engine: Engine, request: Request) -> None:
    address = request.client.host if request.client else "local"
    # A separate short transaction counts failed attempts even when login rolls back.
    bucket = _digest(address).hex()
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM auth_limits WHERE resets_at <= now()"))
        hits = conn.scalar(
            text("""
            INSERT INTO auth_limits (bucket,hits,resets_at) VALUES (:bucket,1,now()+interval '1 minute')
            ON CONFLICT (bucket) DO UPDATE SET hits=auth_limits.hits+1 RETURNING hits
        """),
            {"bucket": bucket},
        )
    if hits > 24:
        raise HTTPException(429, "too_many_attempts", headers={"Retry-After": "60"})


def session_user(conn: Connection, request: Request) -> dict | None:
    token = request.cookies.get(COOKIE)
    if not token or len(token) > 80:
        return None
    result = (
        conn.execute(
            text("""
        SELECT u.id,u.username FROM account_sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token_hash=:digest AND s.expires_at > now()
    """),
            {"digest": _digest(token)},
        )
        .mappings()
        .first()
    )
    return dict(result) if result else None


def require_user(conn: Connection, request: Request, *, lock: bool = False) -> dict:
    if lock:
        # Serialize account mutations with sign-in, password changes and deletion.
        # Re-read the session *after* any wait so revoked tokens cannot write.
        conn.execute(
            text("""
                SELECT id FROM users
                WHERE id = (SELECT user_id FROM account_sessions
                            WHERE token_hash=:digest AND expires_at > now())
                FOR NO KEY UPDATE
            """),
            {"digest": _digest(request.cookies.get(COOKIE, ""))},
        )
    user = session_user(conn, request)
    if not user:
        raise HTTPException(401, "login_required")
    if not compare_digest(
        request.headers.get("X-Profile-Owner", "").encode(), str(user["id"]).encode()
    ):
        raise HTTPException(403, "account_changed")
    return user


@contextmanager
def confirmed_account(engine: Engine, request: Request, payload: ConfirmPassword):
    """Recheck the password inside the transaction protecting the account operation."""
    _check_limit(engine, request)
    with SLOTS, engine.begin() as conn:
        user = require_user(conn, request, lock=True)
        stored = conn.scalar(
            text("SELECT password_hash FROM users WHERE id=:uid"), {"uid": user["id"]}
        )
        try:
            HASHER.verify(stored, payload.current_password.get_secret_value())
        except VerificationError:
            raise HTTPException(403, "invalid_password") from None
        yield conn, user["id"]


def change_password(engine: Engine, request: Request, payload: PasswordChange) -> None:
    with confirmed_account(engine, request, payload) as (conn, uid):
        password = payload.new_password.get_secret_value()
        if payload.current_password.get_secret_value() == password:
            raise HTTPException(422, "unchanged_password")
        conn.execute(
            text("UPDATE users SET password_hash=:hash WHERE id=:uid"),
            {"hash": HASHER.hash(password), "uid": uid},
        )
        conn.execute(
            text("DELETE FROM account_sessions WHERE user_id=:uid"), {"uid": uid}
        )


def active_sessions(conn: Connection, request: Request) -> dict:
    user = require_user(conn, request)
    count = conn.scalar(
        text(
            "SELECT count(*) FROM account_sessions WHERE user_id=:uid AND expires_at>now()"
        ),
        {"uid": user["id"]},
    )
    return {"active": count}


def revoke_others(conn: Connection, request: Request) -> dict:
    user = require_user(conn, request, lock=True)
    removed = conn.scalar(
        text("""
            WITH removed AS (
                DELETE FROM account_sessions
                WHERE user_id=:uid AND token_hash<>:current RETURNING expires_at
            )
            SELECT count(*) FROM removed WHERE expires_at>now()
        """),
        {"uid": user["id"], "current": _digest(request.cookies[COOKIE])},
    )
    return {"active": 1, "revoked": removed}


def revoke(conn: Connection, request: Request) -> None:
    token = request.cookies.get(COOKIE, "")
    conn.execute(
        text(
            "DELETE FROM account_sessions WHERE token_hash=:digest OR expires_at<=now()"
        ),
        {"digest": _digest(token)},
    )


def authenticate(
    engine: Engine,
    credentials: Credentials,
    request: Request,
    response: Response,
    *,
    register: bool,
):
    if register and os.getenv("TD_ALLOW_REGISTRATION", "true").lower() != "true":
        raise HTTPException(403, "registration_closed")
    _check_limit(engine, request)
    name = credentials.username.lower()
    password = credentials.password.get_secret_value()
    with SLOTS, engine.begin() as conn:
        if register:
            uid = conn.scalar(
                text("""
                INSERT INTO users (id,username,password_hash) VALUES (:id,:name,:password)
                ON CONFLICT (username) DO NOTHING RETURNING id
            """),
                {"id": uuid4(), "name": name, "password": HASHER.hash(password)},
            )
            if uid is None:
                raise HTTPException(409, "username_taken")
        else:
            row = conn.execute(
                text(
                    "SELECT id,password_hash FROM users WHERE username=:name FOR NO KEY UPDATE"
                ),
                {"name": name},
            ).first()
            try:
                HASHER.verify(row.password_hash if row else DUMMY_HASH, password)
            except VerificationError:
                raise HTTPException(401, "invalid_login") from None
            if not row:
                raise HTTPException(401, "invalid_login")
            uid = row.id
        revoke(conn, request)
        token = secrets.token_urlsafe(32)
        conn.execute(
            text("""
            INSERT INTO account_sessions (token_hash,user_id,expires_at)
            VALUES (:token,:uid,now()+interval '7 days')
        """),
            {"token": _digest(token), "uid": uid},
        )
    secure = os.getenv("TD_COOKIE_SECURE", "true").lower() != "false"
    response.set_cookie(
        COOKIE,
        token,
        max_age=LIFETIME,
        secure=secure,
        httponly=True,
        samesite="lax",
        path="/api/v1",
    )
    return {"user": {"id": uid, "username": name}}
