"""Run integration tests with an isolated PostgreSQL instance from the pgserver wheel."""

import os
import secrets
import socket
import subprocess
import sys
from contextlib import contextmanager
from importlib.util import find_spec
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def temporary_postgres():
    spec = find_spec("pgserver")
    if not spec or not spec.origin:
        raise SystemExit(
            "Install pgserver==0.1.4 or set TD_TEST_DATABASE_URL and run pytest directly."
        )
    bindir = Path(spec.origin).parent / "pginstall" / "bin"
    with TemporaryDirectory(prefix="tastedna-") as temp:
        data = Path(temp) / "pgdata"
        pwd = Path(temp) / "pw"
        secret = secrets.token_urlsafe(25)
        pwd.write_text(secret, encoding="utf-8")
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        subprocess.run(
            [
                bindir / "initdb",
                "-D",
                data,
                "-U",
                "td_test",
                "-A",
                "scram-sha-256",
                "--pwfile",
                pwd,
                "--encoding=UTF8",
                "--locale=C",
                "--no-sync",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        pwd.unlink()
        ctl = [bindir / "pg_ctl", "-D", data, "-w"]
        log = Path(temp) / "server.log"
        opts = f"-h 127.0.0.1 -p {port} -c unix_socket_directories='' -c log_min_error_statement=panic"
        try:
            subprocess.run(
                ctl + ["-l", log, "-o", opts, "start"],
                check=True,
                stdout=subprocess.DEVNULL,
            )
        except subprocess.CalledProcessError:
            if log.exists():
                print(log.read_text(), file=sys.stderr)
            raise
        try:
            yield f"postgresql+psycopg://td_test:{secret}@127.0.0.1:{port}/postgres"
        finally:
            subprocess.run(
                ctl + ["-m", "fast", "stop"], check=True, stdout=subprocess.DEVNULL
            )


if __name__ == "__main__":
    with temporary_postgres() as url:
        env = dict(os.environ, TD_TEST_DATABASE_URL=url)
        args = sys.argv[1:] or ["backend/tests"]
        if args[0] == "--serve":
            env["TD_DATABASE_URL"] = url
            env["TD_COOKIE_SECURE"] = "false"
            cmd = [
                "uvicorn",
                "backend.main:app",
                "--host",
                "127.0.0.1",
                "--port",
                args[args.index("--port") + 1]
                if "--port" in args
                else os.getenv("PORT", "8000"),
                "--no-access-log",
            ]
        else:
            cmd = ["pytest", "-q", *args]
        result = subprocess.run(
            [sys.executable, "-m", *cmd], check=False, env=env, cwd=ROOT
        )
        raise SystemExit(result.returncode)
