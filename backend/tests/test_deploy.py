"""Exercise the actual Compose bootstrap with a fresh, non-superuser connection."""

import os
import secrets
import shutil
import subprocess
from importlib.util import find_spec
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.engine import make_url

from backend.catalog import ART, CATEGORIES, GALLERY_SIZE, LICENSE_URL
from backend.db import SQL, initialize, make_engine, migrate
from backend.profiles import (
    ProfileData,
    portrait,
    read_profile,
    refresh_portraits,
    write_profile,
)
from scripts.init_env import ROOT, SECRETS, create
from scripts.test_postgres import temporary_postgres


def test_env_is_private_unique_and_never_overwritten(tmp_path):
    shutil.copy(ROOT / ".env.example", tmp_path)
    create(tmp_path)
    dest = tmp_path / ".env"
    original = dest.read_text()
    values = dict(
        line.split("=", 1)
        for line in original.splitlines()
        if "=" in line and not line.startswith("#")
    )
    assert len({values[key] for key in SECRETS}) == len(SECRETS)
    assert all(len(values[key]) == 64 for key in SECRETS)
    if os.name == "posix":
        assert dest.stat().st_mode & 0o777 == 0o600
    with pytest.raises(FileExistsError):
        create(tmp_path)
    assert dest.read_text() == original


def test_compose_role_and_idempotent_bootstrap():
    pg = find_spec("pgserver")
    if not pg or not pg.origin or os.name != "posix" or os.getuid() == 0:
        pytest.skip("Requires a local pgserver wheel and an unprivileged POSIX account")
    bin_dir = Path(pg.origin).parent / "pginstall" / "bin"
    secret = secrets.token_hex(32)
    with temporary_postgres() as url:
        config = make_url(url)
        env = dict(
            os.environ,
            PATH=str(bin_dir) + os.pathsep + os.environ["PATH"],
            PGHOST=config.host,
            PGPORT=str(config.port),
            PGPASSWORD=config.password,
            POSTGRES_USER=config.username,
            POSTGRES_DB=config.database,
            TD_DB_PASSWORD=secret,
        )
        subprocess.run(["sh", ROOT / "deploy/10-app.sh"], check=True, env=env)
        db = make_engine(config.set(username="tastedna_app", password=secret))
        try:
            assert initialize(db) == initialize(db) == GALLERY_SIZE
            with db.connect() as conn:
                assert conn.scalar(
                    text(
                        "SELECT NOT (rolsuper OR rolcreatedb OR rolcreaterole) FROM pg_roles WHERE rolname = current_user"
                    )
                )
                assert conn.scalar(
                    text("SELECT COUNT(*) FROM schema_migrations")
                ) == len(list(SQL.glob("[0-9][0-9][0-9]_*.sql")))
        finally:
            db.dispose()


@pytest.mark.parametrize(
    "schema", [4, 5, 6, 7, 8, 9], ids=["v03", "v04", "v05", "v08", "v09", "v10"]
)
def test_upgrade_retains_record_and_revision(tmp_path, schema):
    """Create an actual legacy database, then upgrade in place without reseeding users."""
    if not find_spec("pgserver") or os.name != "posix" or os.getuid() == 0:
        pytest.skip("Requires a local pgserver wheel and an unprivileged POSIX account")
    for path in SQL.glob(f"00[1-{schema}]_*.sql"):
        shutil.copy(path, tmp_path)
    with temporary_postgres() as url:
        db = make_engine(url)
        try:
            with db.begin() as conn:
                migrate(conn, tmp_path)
                # The previous image table has only the original four domains
                # and lacks the new attribution columns. Preserve real legacy IDs.
                conn.execute(
                    text("""
                    INSERT INTO images (id,category,source_url,credit,license_url,
                                        width,height,catalog_order,browse_order)
                    VALUES (:id,:cat,:url,:credit,:terms,1,1,:idx,:idx)
                    """),
                    [
                        {**item, "terms": LICENSE_URL, "idx": i}
                        for i, item in enumerate(ART)
                        if item["cat"] in ("photo", "fashion", "space", "architecture")
                    ],
                )
            uid = uuid4()
            params = {"uid": uid}
            with db.begin() as conn:
                conn.execute(
                    text("""
                    INSERT INTO users(id,username,password_hash)
                    VALUES (:uid,'upgrade_test','unused')
                """),
                    params,
                )
                conn.execute(
                    text("""
                    INSERT INTO user_profiles(user_id,revision,hidden,target,positive)
                    VALUES (:uid,9,ARRAY['f3992'],array_fill(0.5::float8,ARRAY[8]),ARRAY['a4108'])
                """),
                    params,
                )
                conn.execute(
                    text("""
                    INSERT INTO collections(user_id,id,name,position)
                    VALUES (:uid,'main','',1),(:uid,'trip','旅行',2)
                """),
                    params,
                )
                conn.execute(
                    text("""
                    INSERT INTO collection_items(user_id,collection_id,image_id,position)
                    VALUES (:uid,'trip','a4108',1)
                """),
                    params,
                )
                if schema >= 5:
                    conn.execute(
                        text("UPDATE users SET profile_revision=9 WHERE id=:uid"),
                        params,
                    )
                    conn.execute(
                        text("""
                        UPDATE collections SET template='free', note='暖色', tags=ARRAY['黄昏'],
                        layout='[[0,0,0,1600,1600,0]]'
                        WHERE user_id=:uid AND id='trip'
                    """),
                        params,
                    )
                if schema >= 7:
                    conn.execute(
                        text("""
                        UPDATE collections SET recipe=jsonb_build_object(
                            'axes', ARRAY[0,1,2,3,4,5,6,7], 'cat', 'photo',
                            'diversity', 10, 'ids', ARRAY['p11927'], 'pinned', ARRAY['p11927']
                        ) WHERE user_id=:uid AND id='trip'
                    """),
                        params,
                    )
                if schema >= 8:
                    conn.execute(
                        text(
                            "UPDATE user_profiles SET shortlist=ARRAY['f3992'] WHERE user_id=:uid"
                        ),
                        params,
                    )
                if schema >= 9:
                    conn.execute(
                        text("""
                        UPDATE collections SET project_only=true
                        WHERE user_id=:uid AND id='trip'
                        """),
                        params,
                    )
                conn.execute(
                    text("""
                    INSERT INTO profile_snapshots(user_id,position,at_ms,kind,target,ids,cats,effective)
                    VALUES (:uid,1,1,'test',array_fill(0.25::float8,ARRAY[8]),ARRAY['a4108'],ARRAY['architecture'],20)
                """),
                    params,
                )
                timestamp = conn.scalar(
                    text("SELECT updated_at FROM user_profiles WHERE user_id=:uid"),
                    params,
                )
                payload = conn.scalar(
                    text("SELECT data FROM profile_payloads WHERE user_id=:uid"), params
                )
            initialize(db)
            with db.begin() as conn:
                record = read_profile(conn, uid)
                assert record["revision"] == 9 and record["data"] == payload
                assert record["updated_at"] == timestamp.isoformat()
                assert record["target"] != [0.5] * 8
                assert (record["target"], record["positive"]) == portrait(
                    ProfileData.model_validate(payload)
                )
                assert refresh_portraits(conn) == 0
                payload["draft"] = {"seed": 7, "cats": list(CATEGORIES), "votes": []}
                payload["history"].append(
                    {**payload["history"][0], "at": 2, "cats": list(CATEGORIES)}
                )
                payload["boards"][1].update(
                    {
                        "template": "free",
                        "note": "夜景",
                        "tags": ["城市"],
                        "ids": [a["id"] for a in ART],
                        "recipe": {
                            "axes": [10, 20, 30, 40, 50, 60, 70, 80],
                            "cat": "design",
                            "diversity": 45,
                            "ids": ["a4108"],
                            "pinned": ["a4108"],
                        },
                        "layout": [
                            [i, 0, 0, 1600, 1600, i % 6] for i in range(GALLERY_SIZE)
                        ],
                    }
                )
                updated = write_profile(
                    conn, uid, 9, ProfileData.model_validate(payload)
                )
                assert updated["revision"] == 10 and updated["data"] == payload
        finally:
            db.dispose()
