"""Local PostgreSQL custom archives. Drills only target fresh temporary databases."""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.migrations import plan

DB = ["docker", "compose", "exec", "-T", "db"]
CHECK = """
SELECT json_build_object(
  'history', (SELECT json_object_agg(name,checksum) FROM schema_migrations),
  'images', (SELECT json_agg(id ORDER BY id) FROM images WHERE active),
  'vector', (SELECT extversion FROM pg_extension WHERE extname='vector'),
  'tables', (SELECT count(*) FROM pg_tables WHERE schemaname='public' AND
   tablename IN ('users','account_sessions','studio_vaults','community_rooms','community_notes'))
);
"""


def execute(*args, **kwargs):
    return subprocess.run([*DB, *args], cwd=ROOT, check=True, **kwargs)


def sidecar(path):
    return path.with_suffix(path.suffix + ".sha256")


def create(path):
    checksum = sidecar(path)
    if path.exists() or checksum.exists():
        raise FileExistsError("Choose a fresh archive name")
    with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
        archive = Path(tmp) / "backup"
        with archive.open("xb") as output:
            os.chmod(archive, 0o600)
            execute("pg_dump", "-U", "postgres", "-d", "tastedna", "-Fc", stdout=output)
        with archive.open("rb") as f:
            if f.read(5) != b"PGDMP":
                raise ValueError("Missing PostgreSQL archive header")
            f.seek(0)
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        staged = Path(tmp) / "digest"
        staged.write_text(digest + "\n", encoding="ascii")
        os.chmod(staged, 0o600)
        os.link(archive, path)
        os.link(staged, checksum)
    print("Archive and SHA-256 written")


def drill(path):
    release = json.loads((ROOT / "lib/release.json").read_bytes())
    ids = sorted(item["id"] for item in json.loads((ROOT / "lib/art.json").read_bytes()))
    name = "td_drill_" + uuid4().hex
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != sidecar(path).read_text().strip():
            raise ValueError("Archive checksum mismatch")
        f.seek(0)
        execute("createdb", "-U", "postgres", "-T", "template0", name)
        try:
            execute("pg_restore", "-U", "postgres", "--single-transaction",
                    "--exit-on-error", "-d", name, stdin=f)
            result = execute("psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres",
                             "-d", name, "-c", CHECK, stdout=subprocess.PIPE)
            data = json.loads(result.stdout)
            if plan(ROOT / "backend/sql", data["history"], release["schema"]):
                raise ValueError("Restore needs migrations. Use the matching release.")
            if data["images"] != ids or not data["vector"] or data["tables"] != 5:
                raise ValueError("Restored catalog, extension or tables incomplete")
        finally:
            execute("dropdb", "-U", "postgres", name)
    print("Verified temporary restore, schema, gallery IDs and core tables")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["create", "drill"])
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    if args.archive.suffix != ".dump":
        parser.error("Use a .dump filename")
    (create if args.command == "create" else drill)(args.archive)
