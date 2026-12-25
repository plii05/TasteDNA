"""Exercise the same queries on SQLite, including optimistic versions and both block directions."""
import sqlite3
import unittest
from pathlib import Path

from fastapi import HTTPException
from pydantic import TypeAdapter, ValidationError
from backend import community as c


class SQLite:
    def __init__(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.execute("CREATE TABLE users(id UUID PRIMARY KEY)")
        self.db.executescript((Path(c.__file__).parent / "sql/015_community.sql").read_text())
        self.db.executemany("INSERT INTO users VALUES(?)", [(key,) for key in "abc"])
        self.db.commit()

    def execute(self, statement, args):
        self.cursor = self.db.execute(str(statement), args)
        return self

    def mappings(self):
        return self.cursor


schema = TypeAdapter(c.Action)
art = sorted(c.CORE)[:6]


class Community(unittest.TestCase):
    def setUp(self):
        self.db = SQLite()
        for name in "abc":
            self.profile(name, True, 0)
        self.a, self.b, self.c = [self.view(n)["me"]["handle"] for n in "abc"]

    def view(self, name):
        return c.snapshot(self.db, name)

    def do(self, name, action, **data):
        req = schema.validate_python(dict(action=action, **data))
        with self.db.db:
            c.update(self.db, name, req)
        return self.view(name)

    def profile(self, name, visible, revision):
        return self.do(name, "profile", alias=name, bio=" ", visible=visible,
                       revision=revision, traits=[14]*8)

    def create(self, visible=True):
        return self.do("a", "create", title="Colors", theme="light",
                       picks=art[:3], visible=visible)["rooms"][0]["id"]

    def test_privacy_and_identity_minimization(self):
        room = self.create(False)
        self.assertFalse(self.view("b")["rooms"])
        self.assertNotIn("uid", self.view("b")["people"][0])
        with self.assertRaises(HTTPException):
            self.do("b", "comment", room=room, body="no")
        self.do("a", "visibility", room=room, revision=1, visible=True)
        self.assertTrue(self.view("b")["rooms"])
        self.assertIsNone(self.profile("a", False,1)["me"]["traits"])
        self.assertFalse(self.view("b")["rooms"])
        self.profile("a",True,2)
        self.assertFalse(self.view("b")["rooms"])

    def test_concurrent_collaboration(self):
        room = self.create()
        with self.assertRaises(HTTPException):
            self.do("b","edit",room=room,revision=1,picks=art)
        self.do("a","editor",room=room,member=self.b,add=True,revision=1)
        self.assertTrue(self.view("b")["rooms"][0]["editable"])
        self.do("b","edit",room=room,revision=2,picks=art)
        with self.assertRaises(HTTPException) as conflict:
            self.do("a","edit",room=room,revision=2,picks=art[1:])
        self.assertEqual(conflict.exception.status_code,409)
        with self.assertRaises(HTTPException):
            self.do("b","delete",room=room,revision=3)
        self.do("a","visibility",room=room,revision=3,visible=False)
        self.do("a","visibility",room=room,revision=4,visible=True)
        self.assertFalse(self.view("b")["rooms"][0]["editable"])

    def test_comment_rights_and_blocks(self):
        room=self.create()
        note=self.do("b","comment",room=room,body="nice")["rooms"][0]["notes"][0]["id"]
        self.do("c","remove",note=note)
        self.assertEqual(len(self.view("a")["rooms"][0]["notes"]),1)
        self.do("b","block",member=self.c,add=True)
        self.assertFalse(self.view("c")["rooms"][0]["notes"])
        self.do("a","block",member=self.b,add=True)
        self.assertFalse(self.view("b")["rooms"])
        self.assertFalse(self.view("a")["rooms"][0]["notes"])
        self.do("a","block",member=self.b,add=False)
        self.do("a","remove",note=note)
        self.assertFalse(self.view("b")["rooms"][0]["notes"])

    def test_report_idempotent_and_private_unreportable(self):
        room=self.create()
        for _ in range(2):
            self.do("c","report",kind="room",target=room,reason="spam")
        self.assertEqual(self.db.db.execute("SELECT count(*) FROM community_flags").fetchone()[0],1)
        self.do("a","visibility",room=room,revision=1,visible=False)
        with self.assertRaises(HTTPException):
            self.do("b","report",kind="room",target=room,reason="spam")

    def test_empty_or_extra_content_rejected(self):
        for picks in (art[:2], art+art, [*art[:2],"fake"], [art[0]]*3):
            with self.assertRaises(ValidationError):
                self.do("a","create",picks=picks,theme="forms",visible=True,title="x")
        for body in (" ", "secret\0", "x"*241):
            with self.assertRaises(ValidationError):
                self.do("b","comment",body=body,room=self.a)
        with self.assertRaises(ValidationError):
            self.do("b","comment",body="ok",room=self.a,author=self.c)

    def test_write_limit(self):
        for i in range(1,30):
            self.profile("a",True,i)
        with self.assertRaises(HTTPException) as limit:
            self.profile("a",True,30)
        self.assertEqual(limit.exception.status_code,429)

    def test_moderation_resolves_visible_content_only_once(self):
        from backend.moderate import queue, decide
        key = self.create()
        note = self.do("b","comment",room=key,body="reported")["rooms"][0]["notes"][0]
        self.do("c","report",target=note["id"],kind="note",reason="abuse")
        item, = queue(self.db)
        self.assertEqual(item["current"], {"body":"reported"})
        self.assertNotIn("actor", item)
        decide(self.db,item["id"],"uphold")
        self.assertFalse(self.view("a")["rooms"][0]["notes"])
        self.assertFalse(queue(self.db))
        with self.assertRaises(ValueError):
            decide(self.db,item["id"],"dismiss")
        self.do("a","report",target=self.b,kind="profile",reason="spam")
        decide(self.db,queue(self.db)[0]["id"],"uphold")
        with self.assertRaises(HTTPException):
            self.view("b")
        self.assertFalse(any(p["handle"]==self.b for p in self.view("a")["people"]))

    def test_private_editor_loses_access_and_account_cascades(self):
        key=self.create()
        self.do("a","editor",room=key,member=self.b,add=True,revision=1)
        self.profile("b",False,1)
        self.profile("b",True,2)
        self.assertFalse(self.view("b")["rooms"][0]["editable"])
        self.db.db.execute("DELETE FROM users WHERE id='a'")
        self.assertFalse(self.view("b")["rooms"])
