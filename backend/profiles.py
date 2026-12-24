"""Browser-compatible profiles, with one optimistic revision per account."""

import json
import math
from datetime import date
from hashlib import sha256
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    ValidationError,
    model_validator,
)
from sqlalchemy import Connection, text

from .catalog import ART, CATEGORIES, GALLERY_SIZE, LIB, SEMANTIC, Category


def _gallery() -> tuple[dict[str, str], dict[str, list[float]]]:
    # Use the same precomputed traits and precision as lib/gallery.ts.
    cats = {a["id"]: a["cat"] for a in ART}
    pixels = json.loads((LIB / "features.json").read_bytes())
    traits = {
        k: [
            *pixels[k]["pixel"],
            *(SEMANTIC[k][a] for a in ("modern", "industrial", "vivid")),
        ]
        for k in cats
    }
    return cats, traits


_CATEGORIES, _TRAITS = _gallery()
_AXES_DIGEST = sha256(json.dumps(_TRAITS, sort_keys=True).encode()).digest()


def _image(value: str) -> str:
    if value not in _CATEGORIES:
        raise ValueError("Unknown gallery image")
    return value


def _unique(items: list[str]) -> list[str]:
    if len(set(items)) != len(items):
        raise ValueError("Duplicate identifiers")
    return items


ImageID = Annotated[str, AfterValidator(_image)]
ImageIDs = Annotated[
    list[ImageID], Field(max_length=GALLERY_SIZE), AfterValidator(_unique)
]
Categories = Annotated[
    list[Category], Field(max_length=len(CATEGORIES)), AfterValidator(_unique)
]
Unit = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]


class _Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Vote(_Payload):
    a: ImageID
    b: ImageID
    choice: Literal["a", "b", "both", "none", "skip"]


class TestSession(_Payload):
    seed: int = Field(ge=0, le=0xFFFFFFFF)
    cats: Categories
    votes: list[Vote] = Field(max_length=20)

    @model_validator(mode="after")
    def check_pairs(self) -> Self:
        for vote in self.votes:
            if vote.a == vote.b:
                raise ValueError("Each comparison requires two different photos")
            if self.cats and any(
                _CATEGORIES[x] not in self.cats for x in (vote.a, vote.b)
            ):
                raise ValueError("Photo outside the selected categories")
        return self


LayoutItem = Annotated[
    list[Annotated[int, Field(ge=0, le=10000)]],
    Field(min_length=6, max_length=6),
]


def _whole_number(value: object) -> object:
    # JSON.stringify writes 40.0 as 40. Keep equivalent JSON numbers compatible
    # while leaving booleans, strings and fractional values for strict rejection.
    return int(value) if isinstance(value, float) and value.is_integer() else value


Percent = Annotated[int, Field(ge=0, le=100), BeforeValidator(_whole_number)]


class Recipe(_Payload):
    """The original studio settings, independent of later board edits."""

    axes: list[Percent] = Field(min_length=8, max_length=8)
    cat: Category | Literal[""]
    diversity: Percent
    ids: list[ImageID] = Field(min_length=1, max_length=6)
    pinned: list[ImageID] = Field(max_length=6)

    @model_validator(mode="after")
    def check_selection(self) -> Self:
        _unique(self.ids)
        _unique(self.pinned)
        if not set(self.pinned).issubset(self.ids):
            raise ValueError("Pins must belong to the saved selection")
        return self


def _book_text(max_units: int):
    """Match the browser's single-line inputs and UTF-16 maxlength."""

    def validate(value: str) -> str:
        if (
            any(c in value for c in "\0\r\n\t")
            or len(value.encode("utf-16-le")) > max_units * 2
        ):
            raise ValueError("Invalid book text")
        return value

    return AfterValidator(validate)


class CoverFocus(_Payload):
    x: Unit
    y: Unit
    zoom: float = Field(ge=1, le=3, allow_inf_nan=False)


class Cover(_Payload):
    ids: Annotated[
        list[ImageID], Field(min_length=1, max_length=3), AfterValidator(_unique)
    ]
    format: Literal["portrait", "square", "landscape"]
    layout: Literal["album", "poster", "spread"]
    position: Literal["top", "bottom"]
    align: Literal["left", "center", "right"]
    focus: CoverFocus
    paper: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    title: Annotated[str, Field(max_length=64), _book_text(64)]
    subtitle: Annotated[str, Field(max_length=64), _book_text(64)]
    brand: bool


class Book(_Payload):
    cover: Cover
    order: Annotated[
        list[ImageID], Field(min_length=1, max_length=24), AfterValidator(_unique)
    ]
    captions: dict[ImageID, Annotated[str, Field(max_length=120), _book_text(120)]] = (
        Field(max_length=24)
    )
    intro: Annotated[str, Field(max_length=240), _book_text(240)]
    theme: Literal["paper", "night", "linen"]

    @model_validator(mode="after")
    def check_captions(self) -> Self:
        if not self.captions.keys() <= set(self.order):
            raise ValueError("Captions must belong to pages in this book")
        return self


class Board(_Payload):
    model_config = ConfigDict(serialize_by_alias=True)

    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,80}$")
    name: str = Field(max_length=64)
    ids: ImageIDs
    project_only: bool = Field(default=False, alias="projectOnly")
    note: str = Field(default="", max_length=280)
    tags: list[Annotated[str, Field(min_length=1, max_length=16)]] = Field(
        default_factory=list, max_length=8
    )

    template: (
        Literal["editorial", "grid", "film", "waterfall", "story", "free"] | None
    ) = None
    layout: list[LayoutItem] = Field(default_factory=list, max_length=GALLERY_SIZE)
    recipe: Recipe | None = None
    book: Book | None = None

    @model_validator(mode="after")
    def check_board(self) -> Self:
        # The browser's String.length counts UTF-16 code units.
        if "\0" in self.name or len(self.name.encode("utf-16-le")) > 128:
            raise ValueError("Invalid board name")
        if self.id == "main" and self.name:
            raise ValueError("The main board must have an empty name")
        if self.id == "main" and self.project_only:
            raise ValueError("Saved photos always count toward taste")
        if self.id != "main" and not self.name.replace("\ufeff", "").strip():
            raise ValueError("A custom board must have a name")
        if "\0" in self.note or len(self.note.encode("utf-16-le")) > 560:
            raise ValueError("Invalid board note")
        _unique(self.tags)
        for tag in self.tags:
            if (
                "\0" in tag
                or tag != tag.strip()
                or tag.startswith("\ufeff")
                or tag.endswith("\ufeff")
                or len(tag.encode("utf-16-le")) > 32
            ):
                raise ValueError("Invalid board tag")
        if self.template is None and "template" in self.model_fields_set:
            raise ValueError("Omit an unset template")
        if self.recipe is None and "recipe" in self.model_fields_set:
            raise ValueError("Omit an unset recipe")
        if self.book is None and "book" in self.model_fields_set:
            raise ValueError("Omit an unset book")
        # A cover image can be independent of the pages, but both selections
        # must come from this board. Neither counts as an additional like.
        if self.book is not None and not set(self.book.order).union(
            self.book.cover.ids
        ).issubset(self.ids):
            raise ValueError("Book images must belong to the parent board")
        # Each row identifies a slot, even if its photo has since been removed.
        # Positions are integers in ten-thousandths of the board, not pixel values.
        slots = set()
        for slot, x, y, w, h, depth in self.layout:
            if (
                slot >= GALLERY_SIZE
                or slot in slots
                or min(w, h) < 1600
                or x + w > 10000
                or y + h > 10000
                or depth > 5
            ):
                raise ValueError("Invalid layout slot")
            slots.add(slot)
        return self


class Snapshot(_Payload):
    at: Annotated[int, Field(ge=0, le=8_640_000_000_000_000)] | None
    kind: Literal["test", "manual", "previous"]
    target: list[Unit] = Field(min_length=8, max_length=8)
    ids: ImageIDs
    cats: Categories
    effective: int = Field(ge=1, le=20)

    @model_validator(mode="after")
    def check_snapshot(self) -> Self:
        if not self.ids or not self.cats:
            raise ValueError("A snapshot needs both images and categories")
        if (self.kind == "previous") != (self.at is None):
            raise ValueError("Only legacy records have unknown dates")
        return self


def _folio_text(max_units: int, required: bool = False):
    def validate(value: str) -> str:
        if (
            (required and not value.strip(" \ufeff\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u202f\u205f\u3000"))
            or any(ord(c) < 32 or c in "\x7f\u2028\u2029" for c in value)
            or len(value.encode("utf-16-le")) > max_units * 2
        ):
            raise ValueError("Invalid portfolio text")
        return value

    return AfterValidator(validate)


class FolioChapter(_Payload):
    title: Annotated[str, _folio_text(24, True)]
    ids: Annotated[list[ImageID], Field(min_length=1, max_length=6), AfterValidator(_unique)]


class Byline(_Payload):
    name: Annotated[str, _folio_text(20)]
    bio: Annotated[str, _folio_text(96)]


def _provided(value: object) -> object:
    # Old clients omit these keys. A supplied null is not a browser-valid edit.
    if value is None:
        raise ValueError("Omit unset portfolio fields")
    return value


class PhotoFrame(_Payload):
    x: Percent
    y: Percent
    zoom: Annotated[int, Field(ge=100, le=250), BeforeValidator(_whole_number)]
    span: Annotated[int, Field(ge=1, le=2), BeforeValidator(_whole_number)]


class Folio(Byline):
    model_config = ConfigDict(serialize_by_alias=True)

    title: Annotated[str, _folio_text(36, True)]
    layout: Literal["story", "grid", "film", "cover", "spread", "mosaic"]
    paper: Literal["white", "sand", "ink"]
    sections: list[FolioChapter] = Field(min_length=1, max_length=3)
    cover: Annotated[ImageID | None, BeforeValidator(_provided)] = None
    cover_style: Annotated[
        Literal["inset", "bleed", "type"] | None, BeforeValidator(_provided)
    ] = Field(default=None, alias="coverStyle")
    frames: Annotated[
        dict[ImageID, PhotoFrame] | None, BeforeValidator(_provided)
    ] = Field(default=None, max_length=18)

    @model_validator(mode="after")
    def check_works(self) -> Self:
        works = _unique([work for chapter in self.sections for work in chapter.ids])
        if self.cover is not None and self.cover not in works:
            raise ValueError("Cover must belong to this portfolio")
        if self.frames is not None and not self.frames.keys() <= set(works):
            raise ValueError("Framed works must belong to this portfolio")
        return self


EditTime = Annotated[
    int, Field(ge=0, le=8_640_000_000_000_000), BeforeValidator(_whole_number)
]


class FolioVersion(_Payload):
    at: EditTime
    value: Folio


class SavedFolio(_Payload):
    model_config = ConfigDict(serialize_by_alias=True)

    id: str = Field(pattern=r"^folio-[0-9]{1,16}$")
    value: Folio
    updated_at: Annotated[EditTime | None, BeforeValidator(_provided)] = Field(
        default=None, alias="updatedAt"
    )
    versions: Annotated[
        list[FolioVersion] | None, BeforeValidator(_provided)
    ] = Field(default=None, max_length=8)


class Showcase(Byline):
    featured: Annotated[list[ImageID], Field(max_length=6), AfterValidator(_unique)]
    folios: list[SavedFolio] = Field(max_length=24)

    @model_validator(mode="after")
    def distinct(self) -> Self:
        _unique([item.id for item in self.folios])
        return self


class CalendarEntry(_Payload):
    day: str = Field(pattern=r"^(19|20|21)[0-9]{2}-[0-9]{2}-[0-9]{2}$")
    id: ImageID
    note: Annotated[str, _folio_text(100)]

    @model_validator(mode="after")
    def check_day(self) -> Self:
        date.fromisoformat(self.day)
        return self


class ProfileData(_Payload):
    """The data field of a TasteDNA backup. No images, peer codes or device settings."""

    showcase: Showcase | None = None
    calendar: list[CalendarEntry] = Field(default_factory=list, max_length=3660)
    boards: list[Board] = Field(min_length=1, max_length=4096)
    draft: TestSession | None
    done: TestSession | None
    hidden: ImageIDs
    history: list[Snapshot] = Field(max_length=30)
    shortlist: Annotated[list[ImageID], AfterValidator(_unique)] = Field(
        default_factory=list, max_length=6
    )

    @model_validator(mode="after")
    def check_profile(self) -> Self:
        _unique([entry.day for entry in self.calendar])
        keys = {b.id for b in self.boards}
        if len(keys) != len(self.boards) or "main" not in keys:
            raise ValueError("A unique set of boards including main is required")
        if self.draft is not None and len(self.draft.votes) == 20:
            raise ValueError("A draft cannot contain a completed test")
        if self.done is not None and len(self.done.votes) != 20:
            raise ValueError("A completed test must contain twenty comparisons")
        return self


def _squared(a: list[float], b: list[float]) -> float:
    return sum((x - y) ** 2 for x, y in zip(a, b, strict=True))


def portrait(data: ProfileData) -> tuple[list[float], list[str]]:
    """Recompute lib/archive.ts portrait from evidence, never from historical targets."""
    mass = 1.6
    prior = [mass / 2] * 8
    picked: list[str] = []
    pairs = []

    def anchor(image_id: str, weight: float) -> None:
        nonlocal mass
        mass += abs(weight)
        for i, value in enumerate(_TRAITS[image_id]):
            prior[i] += weight * value if weight > 0 else -weight * (1 - value)

    for vote in data.done.votes if data.done else []:
        a, b = vote.a, vote.b
        if vote.choice in ("both", "none"):
            weight = 0.65 if vote.choice == "both" else -0.42
            anchor(a, weight)
            anchor(b, weight)
            if vote.choice == "both":
                picked.extend((a, b))
        elif vote.choice != "skip":
            winner, loser = (a, b) if vote.choice == "a" else (b, a)
            anchor(winner, 0.3)
            picked.append(winner)
            pairs.append((_TRAITS[winner], _TRAITS[loser]))

    hidden = set(data.hidden)
    # Filter boards before de-duplication. A project photo may independently
    # be a favorite or have explicit test or hide feedback.
    likes = (i for board in data.boards if not board.project_only for i in board.ids)
    for image_id in dict.fromkeys(likes):
        if image_id not in hidden:
            anchor(image_id, 1.6)
            picked.append(image_id)
    for image_id in data.hidden:
        anchor(image_id, -1.2)
    positive = [k for k in dict.fromkeys(picked) if k not in hidden]

    # Same regularized Bradley–Terry update as lib/engine.ts.
    target = [value / mass for value in prior]
    curvature = mass + sum(_squared(w, l) for w, l in pairs)
    for _ in range(64 if pairs else 0):
        gradient = [value - mass * target[i] for i, value in enumerate(prior)]
        for winner, loser in pairs:
            margin = _squared(loser, target) - _squared(winner, target)
            error = 1 / (1 + math.exp(margin))
            for i in range(8):
                gradient[i] += 2 * error * (winner[i] - loser[i])
        step = 0.0
        for i, delta in enumerate(gradient):
            old = target[i]
            target[i] = max(0.0, min(1.0, old + delta / curvature))
            step = max(step, abs(target[i] - old))
        if step < 1e-7:
            break
    return target, positive


def refresh_portraits(conn: Connection) -> int:
    """Recalculate derived fields after gallery calibration, preserving user edits."""
    stale = conn.execute(
        text("""
        SELECT p.user_id, p.revision, v.data
        FROM user_profiles p JOIN profile_payloads v USING (user_id)
        WHERE p.axes_digest IS DISTINCT FROM :digest
        """),
        {"digest": _AXES_DIGEST},
    )
    refreshed = 0
    for uid, revision, payload in stale:
        try:
            data = ProfileData.model_validate(payload)
        except ValidationError:
            # A retired work can make a legacy backup unreadable by this build.
            # Leave its record untouched and retry if the work returns later.
            continue
        target, positive = portrait(data)
        refreshed += conn.execute(
            text("""
            UPDATE user_profiles SET target=:target, positive=:positive, axes_digest=:digest
            WHERE user_id=:uid AND revision=:revision
            """),
            {
                "uid": uid,
                "revision": revision,
                "digest": _AXES_DIGEST,
                "target": target,
                "positive": positive,
            },
        ).rowcount
    return refreshed


class RevisionConflict(Exception):
    """The server copy has changed since this device last read it."""


class ProfileNotFound(Exception):
    """No current profile exists at this revision."""


def read_profile(conn: Connection, user_id: UUID) -> dict:
    row = (
        conn.execute(
            text("""
            SELECT u.profile_revision AS revision, p.updated_at, p.data, p.target, p.positive
            FROM users u LEFT JOIN profile_payloads p ON p.user_id=u.id
            WHERE u.id=:uid
        """),
            {"uid": user_id},
        )
        .mappings()
        .one_or_none()
    )
    if row is None or row["data"] is None:
        return {
            "revision": row["revision"] if row else 0,
            "updated_at": None,
            "data": None,
            "target": None,
            "positive": [],
        }
    return {**row, "updated_at": row["updated_at"].isoformat()}


def _advance(conn: Connection, user_id: UUID, expected_revision: int) -> int:
    # Compare and increment in the same statement, including after a deletion.
    revision = conn.scalar(
        text("""
            UPDATE users SET profile_revision=profile_revision+1
            WHERE id=:uid AND profile_revision=:expected RETURNING profile_revision
        """),
        {"uid": user_id, "expected": expected_revision},
    )
    if revision is None:
        raise RevisionConflict("Reload the saved profile before replacing it")
    return revision


def delete_profile(conn: Connection, user_id: UUID, expected_revision: int) -> dict:
    key = {"uid": user_id}
    current = conn.scalar(
        text("SELECT profile_revision FROM users WHERE id=:uid FOR NO KEY UPDATE"), key
    )
    if current != expected_revision:
        raise RevisionConflict("Reload the saved profile before deleting it")
    deleted = conn.scalar(
        text("DELETE FROM user_profiles WHERE user_id=:uid RETURNING revision"), key
    )
    if deleted is None:
        raise ProfileNotFound("The profile is already empty")
    # Profile children and recommendation interactions use ON DELETE CASCADE.
    conn.execute(text("DELETE FROM recommendation_logs WHERE user_id=:uid"), key)
    _advance(conn, user_id, expected_revision)
    return read_profile(conn, user_id)


_UPSERT = text("""
    INSERT INTO user_profiles (user_id, revision, hidden, target, positive, axes_digest, shortlist, showcase, calendar)
    VALUES (:uid, :revision, :hidden, :target, :positive, :digest, :shortlist, CAST(:showcase AS jsonb), CAST(:calendar AS jsonb))
    ON CONFLICT (user_id) DO UPDATE SET revision=EXCLUDED.revision,
        updated_at=clock_timestamp(), hidden=EXCLUDED.hidden,
        shortlist=EXCLUDED.shortlist, showcase=EXCLUDED.showcase,
        calendar=EXCLUDED.calendar,
        target=EXCLUDED.target, positive=EXCLUDED.positive, axes_digest=EXCLUDED.axes_digest
""")

# A single set-based insert handles even large boards without one round-trip per photo.
_BOARDS = text("""
    WITH boards AS (
        SELECT item ->> 'id' AS id, item ->> 'name' AS name, item -> 'ids' AS ids, position,
               item ->> 'note' AS note, item ->> 'template' AS template, item -> 'layout' AS layout,
               NULLIF(ARRAY(SELECT jsonb_array_elements_text(item -> 'tags')), '{}') AS tags,
               item -> 'recipe' AS recipe, item -> 'book' AS book,
               COALESCE((item ->> 'projectOnly')::boolean, false) AS project_only
        FROM jsonb_array_elements(CAST(:boards AS jsonb)) WITH ORDINALITY b(item, position)
    ), created AS (
        INSERT INTO collections (user_id, id, name, position, note, tags, template, layout,
                                 recipe, book, project_only)
        SELECT :uid, id, name, position, note, tags, template, layout, recipe, book, project_only
        FROM boards RETURNING user_id, id
    )
    INSERT INTO collection_items (user_id, collection_id, image_id, position)
    SELECT c.user_id, c.id, img.id, img.position
    FROM created c JOIN boards b ON b.id = c.id
    CROSS JOIN LATERAL jsonb_array_elements_text(b.ids) WITH ORDINALITY img(id, position)
""")


def write_profile(
    conn: Connection, user_id: UUID, expected_revision: int, data: ProfileData
) -> dict:
    """Compare-and-swap in the caller's transaction, including all dependent rows."""
    target, positive = portrait(data)
    key = {"uid": user_id}
    revision = _advance(conn, user_id, expected_revision)
    conn.execute(
        _UPSERT,
        {
            **key,
            "revision": revision,
            "target": target,
            "positive": positive,
            "hidden": data.hidden,
            "shortlist": data.shortlist,
            "showcase": data.showcase.model_dump_json(exclude_none=True) if data.showcase else None,
            "calendar": json.dumps([entry.model_dump() for entry in data.calendar]) if data.calendar else None,
            "digest": _AXES_DIGEST,
        },
    )

    if revision > 1:
        conn.execute(text("DELETE FROM test_sessions WHERE user_id=:uid"), key)
        conn.execute(text("DELETE FROM collections WHERE user_id=:uid"), key)
        conn.execute(text("DELETE FROM profile_snapshots WHERE user_id=:uid"), key)

    boards = [b.model_dump(exclude_defaults=True) for b in data.boards]
    conn.execute(_BOARDS, {**key, "boards": json.dumps(boards, ensure_ascii=False)})
    for kind, session in (("draft", data.draft), ("done", data.done)):
        if session is None:
            continue
        session_key = {**key, "kind": kind}
        conn.execute(
            text(
                "INSERT INTO test_sessions (user_id, kind, seed, cats) VALUES (:uid, :kind, :seed, :cats)"
            ),
            {**session_key, "seed": session.seed, "cats": session.cats},
        )
        if session.votes:
            conn.execute(
                text("""INSERT INTO preferences (user_id, kind, position, image_a, image_b, choice)
                        VALUES (:uid, :kind, :position, :a, :b, :choice)"""),
                [
                    {**session_key, "position": i, **v.model_dump()}
                    for i, v in enumerate(session.votes, 1)
                ],
            )
    if data.history:
        conn.execute(
            text("""INSERT INTO profile_snapshots
                    (user_id, position, at_ms, kind, target, ids, cats, effective)
                    VALUES (:uid, :position, :at, :kind, :target, :ids, :cats, :effective)"""),
            [
                {**key, "position": i, **h.model_dump()}
                for i, h in enumerate(data.history, 1)
            ],
        )
    return read_profile(conn, user_id)
