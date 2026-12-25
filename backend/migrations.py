"""Check the complete migration history before running any pending SQL."""
from hashlib import sha256


def plan(directory, applied, expected=None):
    paths = sorted(directory.glob("[0-9][0-9][0-9]_*.sql"))
    if expected is not None and len(paths) != expected:
        raise RuntimeError("Release and migration directory disagree")
    if not paths or any(int(p.name[:3]) != n for n, p in enumerate(paths, 1)):
        raise RuntimeError("Migration numbers must be contiguous and unique")
    if set(applied) != {p.name for p in paths[:len(applied)]}:
        raise RuntimeError("Unknown or missing applied migrations. Check database and release.")
    pending = []
    for path in paths:
        sql = path.read_text(encoding="utf-8")
        digest = sha256(sql.encode()).hexdigest()
        if path.name not in applied:
            pending.append((path, sql, digest))
        elif applied[path.name] != digest:
            raise RuntimeError(f"Applied migration {path.name} changed. Add a new migration.")
    return pending
