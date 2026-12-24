"""Integration tests use a dedicated database. No fallback to the live connection."""

import os
from uuid import uuid4

import pytest
from sqlalchemy import text


@pytest.fixture(scope="session")
def engine():
    from backend.db import initialize, make_engine

    url = os.getenv("TD_TEST_DATABASE_URL")
    if not url or url == os.getenv("TD_DATABASE_URL"):
        pytest.fail(
            "Run python scripts/test_postgres.py or set a separate TD_TEST_DATABASE_URL"
        )
    engine = make_engine(url)
    initialize(engine)
    yield engine
    engine.dispose()


@pytest.fixture()
def conn(engine):
    with engine.connect() as session:
        txn = session.begin()
        try:
            yield session
        finally:
            if txn.is_active:
                txn.rollback()


def new_user(conn):
    uid = uuid4()
    conn.execute(
        text(
            "INSERT INTO users(id, username, password_hash) VALUES (:id,:name,'unused')"
        ),
        {"id": uid, "name": "test_" + uid.hex[:20]},
    )
    return uid


@pytest.fixture()
def user_id(conn):
    return new_user(conn)


@pytest.fixture()
def other_id(conn):
    return new_user(conn)


@pytest.fixture()
def book():
    return {
        "cover": {
            "ids": ["a4108"],
            "format": "portrait",
            "layout": "album",
            "position": "bottom",
            "align": "left",
            "focus": {"x": 0, "y": 1, "zoom": 1.58},
            "paper": "#cC9922",
            "title": "旅行 🌅",
            "subtitle": "",
            "brand": False,
        },
        "theme": "linen",
        "order": ["p11927", "f13795"],
        "captions": {"p11927": "海风", "f13795": ""},
        "intro": "这片海和那座城",
    }
