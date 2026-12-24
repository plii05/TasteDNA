"""One transaction per migration batch. The bootstrap lock also serializes seeders."""

import os
from hashlib import sha256
from pathlib import Path

from sqlalchemy import URL, create_engine, text
from sqlalchemy.engine import Connection, Engine, make_url

from .catalog import seed_catalog
from .profiles import refresh_portraits

SQL = Path(__file__).with_name("sql")


def make_engine(url: str | None = None) -> Engine:
    setting = url or os.getenv("TD_DATABASE_URL")
    if setting:
        location = make_url(setting).set(drivername="postgresql+psycopg")
    else:
        location = URL.create(
            "postgresql+psycopg",
            username=os.environ["TD_DB_USER"],
            password=os.environ["TD_DB_PASSWORD"],
            database=os.environ["TD_DB_NAME"],
            host=os.environ["TD_DB_HOST"],
            port=int(os.getenv("TD_DB_PORT", "5432")),
        )
    return create_engine(
        location,
        pool_pre_ping=True,
        hide_parameters=True,
        connect_args={"connect_timeout": 6},
        pool_size=5,
        max_overflow=5,
    )


def migrate(conn: Connection, directory: Path) -> None:
    conn.exec_driver_sql("""
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )""")
    applied = dict(
        conn.execute(text("SELECT name, checksum FROM schema_migrations")).all()
    )
    for path in sorted(directory.glob("[0-9][0-9][0-9]_*.sql")):
        sql = path.read_text(encoding="utf-8")
        digest = sha256(sql.encode()).hexdigest()
        if path.name in applied:
            if digest != applied[path.name]:
                raise RuntimeError(
                    f"Applied migration {path.name} changed. Add a new migration."
                )
            continue
        conn.exec_driver_sql(sql, execution_options={"no_parameters": True})
        conn.execute(
            text("INSERT INTO schema_migrations (name, checksum) VALUES (:n,:d)"),
            {"n": path.name, "d": digest},
        )


def initialize(engine: Engine) -> int:
    with engine.begin() as conn:
        conn.execute(text("SELECT pg_advisory_xact_lock(804021131)"))
        migrate(conn, SQL)
        count = seed_catalog(conn)
        refresh_portraits(conn)
        return count


if __name__ == "__main__":
    print(f"Initialized {initialize(make_engine())} images.")
