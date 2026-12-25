import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.migrations import plan
from backend.operations import API, RELEASE, VERSION, attach, production
from scripts import backup


class Operations(unittest.TestCase):
    def test_default(self):
        app = FastAPI()
        attach(app)
        with TestClient(app) as client:
            self.assertEqual(client.get(API + "/live").json(), {"status": "alive"})
            self.assertEqual(client.get(API + "/version").json(), RELEASE)
            self.assertEqual(client.get(API + "/metrics").status_code, 404)

    def test_privacy_and_headers(self):
        app = FastAPI()
        attach(app, metrics=True)
        @app.get(API + "/ok")
        def ok():
            return {}
        with TestClient(app) as client:
            a = client.get(API + "/ok")
            b = client.get(API + "/private?tag=xyz")
            self.assertNotEqual(a.headers["x-request-id"], b.headers["x-request-id"])
            self.assertEqual(b.headers["cache-control"], "no-store")
            self.assertEqual(b.headers["x-tastedna-version"], VERSION)
            self.assertIn("frame-ancestors 'none'", b.headers["content-security-policy"])
            m = client.get(API + "/metrics").json()
            self.assertEqual((m["completed"], m["active"], m["http"]["4xx"]), (2, 0, 1))
            self.assertEqual(sum(m["latency_ms"].values()), 2)
            self.assertNotIn("private", str(m))
            self.assertNotIn("xyz", str(m))

    def test_mode(self):
        with patch.dict(os.environ, TD_MODE="production", TD_COOKIE_SECURE="false"):
            with self.assertRaises(RuntimeError):
                production()
            os.environ["TD_COOKIE_SECURE"] = "true"
            self.assertTrue(production())
            os.environ["TD_MODE"] = "typo"
            with self.assertRaises(RuntimeError):
                production()


class Migration(unittest.TestCase):
    def test_history(self):
        db = backup.ROOT / "backend/sql"
        rows = plan(db, {}, RELEASE["schema"])
        history = {p.name: digest for p, _, digest in rows}
        self.assertFalse(plan(db, history))
        self.assertEqual(plan(db, dict(list(history.items())[:4])), rows[4:])
        for wrong in [dict(history, future="x"), dict(list(history.items())[1:]),
                      {**history, rows[0][0].name: "modified"}]:
            with self.assertRaises(RuntimeError):
                plan(db, wrong)
        with self.assertRaises(RuntimeError):
            plan(db, {}, RELEASE["schema"] + 1)

    def test_sequence(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            (path / "002_b.sql").touch()
            with self.assertRaises(RuntimeError):
                plan(path, {})
            (path / "001_a.sql").touch()
            (path / "001_c.sql").touch()
            with self.assertRaises(RuntimeError):
                plan(path, {})


class Restore(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "test.dump"
        self.commands = []
        self.fail = ""
        def simulate(cmd, *args, **kw):
            self.commands.append((cmd, *args))
            if cmd == self.fail:
                raise RuntimeError("interrupted")
            if cmd == "pg_dump":
                kw["stdout"].write(b"PGDMP contents")
            if cmd == "pg_restore":
                self.assertEqual(kw["stdin"].read(), b"PGDMP contents")
            if cmd == "psql":
                history = {p.name: digest for p, _, digest in plan(backup.ROOT / "backend/sql", {})}
                images = sorted(i["id"] for i in json.loads((backup.ROOT / "lib/art.json").read_bytes()))
                return SimpleNamespace(stdout=json.dumps(dict(
                    history=history, images=images, vector="yes", tables=5)))
        runner = patch.object(backup, "execute", simulate)
        runner.start()
        self.addCleanup(runner.stop)
        backup.create(self.path)

    def test_no_overwrite_or_corrupt_restore(self):
        with self.assertRaises(FileExistsError):
            backup.create(self.path)
        self.path.write_bytes(b"damaged")
        with self.assertRaises(ValueError):
            backup.drill(self.path)
        self.assertEqual(len(self.commands), 1)

    def test_cleanup(self):
        self.fail = "pg_restore"
        with self.assertRaises(RuntimeError):
            backup.drill(self.path)
        self.assertEqual(self.commands[-1][0], "dropdb")
        self.assertEqual(self.commands[-1][-1], self.commands[1][-1])

    def test_creation_failure_never_drops(self):
        self.fail = "createdb"
        with self.assertRaises(RuntimeError):
            backup.drill(self.path)
        self.assertEqual(len(self.commands), 2)

    def test_roundtrip_commands(self):
        backup.drill(self.path)
        name = self.commands[1][-1]
        self.assertRegex(name, "^td_drill_[0-9a-f]{32}$")
        self.assertEqual([cmd[0] for cmd in self.commands],
                         ["pg_dump", "createdb", "pg_restore", "psql", "dropdb"])
        for cmd in self.commands[1:]:
            self.assertIn(name, cmd)
            self.assertNotIn("tastedna", cmd)
