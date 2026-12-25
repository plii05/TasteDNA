"""Member-only gallery. Call actions inside the account and community write locks."""
import json
import time
from pathlib import Path
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import text

CORE = {r["id"] for r in json.loads((Path(__file__).resolve().parents[1] / "lib/art.json").read_bytes())}
Handle = Annotated[str, Field(pattern=r"^[a-f0-9]{32}$")]
Revision = Annotated[int, Field(ge=0, le=2147483646)]
Theme = Literal["light", "forms", "quiet"]
Safe = Annotated[str, Field(pattern=r"^[^\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]*$")]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)


class Profile(Input):
    action: Literal["profile"]
    revision: Revision
    alias: Safe = Field(min_length=1, max_length=32)
    bio: Safe = Field(max_length=120)
    visible: bool
    traits: list[Annotated[int, Field(ge=0, le=30)]] | None = Field(None, min_length=8, max_length=8)


class Selection(Input):
    picks: list[str] = Field(min_length=3, max_length=6)

    @field_validator("picks")
    @classmethod
    def valid_picks(cls, picks):
        if len(set(picks)) != len(picks) or not CORE.issuperset(picks):
            raise ValueError("invalid picks")
        return picks


class Create(Selection):
    action: Literal["create"]
    title: Safe = Field(min_length=1, max_length=60)
    theme: Theme
    visible: bool


class Change(Input):
    room: Handle
    revision: Revision


class Edit(Change, Selection):
    action: Literal["edit"]


class Visibility(Change):
    action: Literal["visibility"]
    visible: bool


class Editor(Change):
    action: Literal["editor"]
    member: Handle
    add: bool


class Delete(Change):
    action: Literal["delete"]


class Comment(Input):
    action: Literal["comment"]
    room: Handle
    body: Safe = Field(min_length=1, max_length=240)


class Remove(Input):
    action: Literal["remove"]
    note: Handle


class Block(Input):
    action: Literal["block"]
    member: Handle
    add: bool


class Report(Input):
    action: Literal["report"]
    kind: Literal["profile", "room", "note"]
    target: Handle
    reason: Literal["spam", "abuse", "rights", "other"]


Action = Annotated[Profile | Create | Edit | Visibility | Editor | Delete | Comment | Remove | Block | Report,
                   Field(discriminator="action")]


def execute(conn, query, **params):
    return conn.execute(text(query), params)


def rows(conn, query, **params):
    return [dict(r) for r in execute(conn, query, **params).mappings()]


def first(conn, query, **params):
    return next(iter(rows(conn, query, **params)), None)


def require(condition, status=403, message="not_allowed"):
    if not condition:
        raise HTTPException(status, message)


def check_revision(current, expected):
    require(current == expected, 409, "revision_conflict")


def person(conn, uid):
    me = first(conn, """SELECT handle,alias,bio,traits,visible,revision,suspended
                        FROM community_people WHERE uid=:uid""", uid=uid)
    if me:
        require(not me.pop("suspended"))
        me["visible"] = bool(me["visible"])
        me["traits"] = json.loads(me["traits"]) if me["traits"] else None
    return me


# Both directions apply to all public reads, including comments on third-party boards.
VISIBLE = """p.visible AND NOT p.suspended AND NOT EXISTS (
    SELECT 1 FROM community_blocks b WHERE (b.actor=:me AND b.target=p.handle)
    OR (b.target=:me AND b.actor=p.handle))"""


def public(conn, me, member):
    return first(conn, f"SELECT p.handle FROM community_people p WHERE p.handle=:member AND {VISIBLE}",
                 me=me, member=member)


def room_for(conn, me, rid):
    return first(conn, f"""SELECT r.* FROM community_rooms r JOIN community_people p ON p.handle=r.author
         WHERE r.id=:rid AND (r.author=:me OR (r.visible AND {VISIBLE}))""", me=me, rid=rid)


def snapshot(conn, uid):
    account = person(conn, uid)
    me = account["handle"] if account else ""
    people = rows(conn, f"""SELECT handle,alias,bio,traits FROM community_people p
                   WHERE {VISIBLE} AND handle<>:me ORDER BY changed DESC,handle LIMIT 60""", me=me)
    for p in people:
        p["traits"] = json.loads(p["traits"]) if p["traits"] else None
    blocked = rows(conn, """SELECT target FROM community_blocks WHERE actor=:me ORDER BY target""", me=me)
    rooms = rows(conn, f"""SELECT r.*,p.alias FROM community_rooms r JOIN community_people p ON p.handle=r.author
        WHERE r.author=:me OR (r.visible AND {VISIBLE})
        ORDER BY CASE WHEN r.author=:me THEN 0
        WHEN EXISTS (SELECT 1 FROM community_editors e WHERE e.member=:me AND e.room=r.id)
        THEN 1 ELSE 2 END, r.changed DESC,r.id LIMIT 60""", me=me)
    by_id = {}
    for r in rooms:
        r.update(picks=json.loads(r["picks"]), visible=bool(r["visible"]), notes=[], editors=[], editable=False)
        by_id[r["id"]] = r
    if rooms:
        args = {f"r{i}": key for i, key in enumerate(by_id)}
        ids = ",".join(":" + k for k in args)
        for e in rows(conn, f"""SELECT room,member,alias FROM community_editors e
              JOIN community_people p ON p.handle=e.member WHERE room IN ({ids}) AND {VISIBLE}""", me=me, **args):
            r = by_id[e["room"]]
            if e["member"] == me:
                r["editable"] = True
            if r["author"] == me:
                r["editors"].append({"handle":e["member"],"alias":e["alias"]})
        for n in rows(conn, f"""SELECT n.id,n.room,n.author,p.alias,n.body,n.changed FROM community_notes n
              JOIN community_people p ON p.handle=n.author
              WHERE n.room IN ({ids}) AND {VISIBLE} ORDER BY n.changed,n.id""", me=me, **args):
            by_id[n["room"]]["notes"].append(n)
    return dict(me=account, people=people, rooms=rooms, blocked=[b["target"] for b in blocked])


def update(conn, uid, req):
    now = int(time.time() * 1000)
    account = person(conn, uid)
    me = account["handle"] if account else uuid4().hex
    execute(conn, """INSERT INTO community_limits(uid,resets,hits) VALUES(:uid,:end_at,1)
      ON CONFLICT(uid) DO UPDATE SET
      hits=CASE WHEN community_limits.resets<=:now THEN 1 ELSE community_limits.hits+1 END,
      resets=CASE WHEN community_limits.resets<=:now THEN :end_at ELSE community_limits.resets END""",
      uid=uid, now=now, end_at=now+60000)
    hits = first(conn, "SELECT hits FROM community_limits WHERE uid=:uid", uid=uid)["hits"]
    require(hits<=30, 429, "too_many_actions")
    if isinstance(req, Profile):
        check_revision(account["revision"] if account else 0,req.revision)
        execute(conn, """INSERT INTO community_people(uid,handle,alias,bio,visible,traits,changed)
            VALUES(:uid,:me,:alias,:bio,:visible,:traits,:now)
            ON CONFLICT(uid) DO UPDATE SET alias=excluded.alias,bio=excluded.bio,
            visible=excluded.visible,traits=excluded.traits,changed=excluded.changed,
            revision=community_people.revision+1""",
            uid=uid, me=me, alias=req.alias, bio=req.bio, visible=req.visible,
            traits=json.dumps(req.traits) if req.visible and req.traits else None,now=now)
        if not req.visible:
            execute(conn,"""DELETE FROM community_editors WHERE member=:me
                OR room IN (SELECT id FROM community_rooms WHERE author=:me)""",me=me)
            execute(conn,"""UPDATE community_rooms SET visible=FALSE,revision=revision+1
                WHERE author=:me AND visible""",me=me)
        return
    require(account,403,"profile_required")
    if isinstance(req, Create):
        require(not req.visible or account["visible"])
        count = first(conn,"SELECT count(*) AS total FROM community_rooms WHERE author=:me",me=me)
        require(count["total"]<15,409,"room_limit")
        execute(conn,"""INSERT INTO community_rooms(id,author,title,theme,picks,visible,changed)
                        VALUES(:id,:me,:title,:theme,:picks,:visible,:now)""",id=uuid4().hex,
                me=me,title=req.title,theme=req.theme,picks=json.dumps(req.picks),visible=req.visible,now=now)
    elif isinstance(req,Change):
        room = room_for(conn,me,req.room)
        require(room,404,"not_found")
        owner = room["author"] == me
        require(owner or (isinstance(req,Edit) and account["visible"] and first(conn,
            "SELECT member FROM community_editors WHERE room=:room AND member=:me",room=req.room,me=me)))
        check_revision(room["revision"],req.revision)
        if isinstance(req,Delete):
            execute(conn,"DELETE FROM community_rooms WHERE id=:room",room=req.room)
            return
        if isinstance(req,Visibility):
            require(not req.visible or account["visible"])
            execute(conn,"UPDATE community_rooms SET visible=:v WHERE id=:room",v=req.visible,room=req.room)
            if not req.visible:
                execute(conn,"DELETE FROM community_editors WHERE room=:room",room=req.room)
        if isinstance(req,Editor):
            require(req.member!=me and room["visible"])
            if req.add:
                require(public(conn,me,req.member))
                n = first(conn,"SELECT count(*) AS total FROM community_editors WHERE room=:room",room=req.room)
                require(n["total"]<5,409,"editor_limit")
                execute(conn,"""INSERT INTO community_editors(room,member) VALUES(:room,:member)
                     ON CONFLICT(room,member) DO NOTHING""",room=req.room,member=req.member)
            else:
                execute(conn,"DELETE FROM community_editors WHERE room=:room AND member=:member",
                        room=req.room,member=req.member)
        if isinstance(req,Edit):
            execute(conn,"UPDATE community_rooms SET picks=:picks WHERE id=:room",
                    room=req.room,picks=json.dumps(req.picks))
        execute(conn,"UPDATE community_rooms SET revision=revision+1,changed=:now WHERE id=:room",
                room=req.room,now=now)
    elif isinstance(req, Comment):
        room = room_for(conn,me,req.room)
        require(account["visible"] and room and room["visible"])
        total = first(conn,"SELECT count(*) AS total FROM community_notes WHERE room=:room",room=req.room)
        require(total["total"]<30,409,"note_limit")
        execute(conn,"INSERT INTO community_notes(id,room,author,body,changed) VALUES(:id,:room,:me,:body,:now)",
                id=uuid4().hex,room=req.room,me=me,body=req.body,now=now)
    elif isinstance(req,Remove):
        # Authors can withdraw their comments even when a board becomes private.
        execute(conn,"""DELETE FROM community_notes WHERE id=:note AND
                (author=:me OR room IN (SELECT id FROM community_rooms WHERE author=:me))""",
                me=me,note=req.note)
    elif isinstance(req,Block):
        require(req.member!=me)
        if req.add:
            require(public(conn,me,req.member))
            execute(conn,"""INSERT INTO community_blocks(actor,target) VALUES(:me,:other)
                   ON CONFLICT(actor,target) DO NOTHING""",me=me,other=req.member)
            execute(conn,"""DELETE FROM community_editors WHERE
                (member=:me AND room IN (SELECT id FROM community_rooms WHERE author=:other))
             OR (member=:other AND room IN (SELECT id FROM community_rooms WHERE author=:me))""",
                me=me,other=req.member)
        else:
            execute(conn,"DELETE FROM community_blocks WHERE actor=:me AND target=:other",me=me,other=req.member)
    elif isinstance(req,Report):
        if req.kind=="profile":
            require(req.target!=me and public(conn,me,req.target))
        elif req.kind=="room":
            room=room_for(conn,me,req.target)
            require(room and room["author"]!=me)
        else:
            note=first(conn,"SELECT author,room FROM community_notes WHERE id=:id",id=req.target)
            require(note and note["author"]!=me and public(conn,me,note["author"])
                    and room_for(conn,me,note["room"]))
        execute(conn,"""INSERT INTO community_flags(id,actor,kind,target,reason,changed)
          VALUES(:id,:me,:kind,:target,:reason,:now) ON CONFLICT(actor,kind,target) DO NOTHING""",
          id=uuid4().hex,me=me,kind=req.kind,target=req.target,reason=req.reason,now=now)
