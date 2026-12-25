"""Call mutate only within the transaction holding the authenticated user's row lock."""
import json

from fastapi import HTTPException
from sqlalchemy import text

from .studio import MAX_BYTES, Shelf


def read(conn, uid):
    row = conn.execute(text("""
        SELECT revision, current_data, previous_data, changed_at
        FROM studio_vaults WHERE user_id=:uid
    """), {"uid": uid}).mappings().first()
    if not row:
        return dict(revision=0, current=None, previous=None, changed_at=None)
    return dict(
        revision=row["revision"], changed_at=row["changed_at"],
        current=json.loads(row["current_data"]) if row["current_data"] else None,
        previous=json.loads(row["previous_data"]) if row["previous_data"] else None,
    )


def mutate(conn, uid, expected: int, data: Shelf | None):
    before = read(conn, uid)
    if expected != before["revision"]:
        raise HTTPException(409, "revision_conflict")
    if data is None and not before["current"]:
        raise HTTPException(404, "empty_studio")
    raw = data.model_dump_json(exclude_none=True) if data else None
    if raw and len(raw.encode()) > MAX_BYTES:
        raise HTTPException(413, "too_large")
    if data and before["current"] == data.model_dump(exclude_none=True):
        return before
    conn.execute(text("""
        INSERT INTO studio_vaults (user_id,revision,current_data) VALUES (:uid,1,:data)
        ON CONFLICT (user_id) DO UPDATE SET
            previous_data=CASE WHEN excluded.current_data IS NULL THEN NULL
                               ELSE studio_vaults.current_data END,
            current_data=excluded.current_data, revision=studio_vaults.revision+1,
            changed_at=now()
    """), {"uid": uid, "data": raw})
    return read(conn, uid)
