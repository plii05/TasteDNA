"""Round-trip fixtures from the browser's backup data contract."""

from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from datetime import datetime
from threading import Barrier
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import text

from backend.catalog import CATEGORIES, GALLERY_SIZE
from backend.profiles import (
    ProfileData,
    RevisionConflict,
    portrait,
    read_profile,
    refresh_portraits,
    write_profile,
)


def empty():
    return {
        "boards": [{"id": "main", "name": "", "ids": []}],
        "draft": None,
        "done": None,
        "hidden": [],
        "history": [],
    }


def fixture():
    # Same IDs and response order as the reference lib/archive.ts portrait run.
    ids = ["f3992", "f4419", "f13795", "f4316", "f19780", "f4009"]
    votes = [
        {"a": ids[i], "b": ids[i + 1], "choice": choice}
        for i, choice in enumerate(["a", "b", "both", "none", "skip"])
    ]
    history = {
        "at": None,
        "kind": "previous",
        "target": [0, 1, 0.35, 0.6, 0.7, 0.45, 0.33, 0.22],
        "cats": ["photo", "fashion"],
        "ids": ["p11927", "f3992"],
        "effective": 16,
    }
    return {
        "done": {"seed": 0, "cats": ["fashion"], "votes": votes * 4},
        "draft": {"seed": 4294967295, "cats": [], "votes": votes[:3]},
        "boards": [
            {"id": "main", "name": "", "ids": ["f4419", "f3992", "a4108"]},
            {
                "id": "shared",
                "name": "二人’s board",
                "ids": ["f13795", "a4108", "p11927"],
            },
            {"id": "duo-2", "name": "🌅", "ids": []},
        ],
        "hidden": ["f3992", "a19321"],
        "history": [history, {**history, "at": 1_798_455_600_024, "kind": "test"}],
    }


def test_profile_matches_browser_math_and_order(monkeypatch):
    # A fixed set of synthetic axes makes the browser's numeric reference
    # independent of additions to the gallery. The live gallery is checked
    # separately by the cross-runtime tests in test_parity.py.
    ids = [
        "f3992",
        "f4419",
        "f13795",
        "f4316",
        "f19780",
        "f4009",
        "p11927",
        "a4108",
        "a19321",
    ]
    traits = {
        key: [(i + 1) * (k + 2) % 11 / 10 for k in range(8)]
        for i, key in enumerate(ids)
    }
    monkeypatch.setattr("backend.profiles._TRAITS", traits)
    target, positive = portrait(ProfileData.model_validate(fixture()))
    assert positive == ["f13795", "f4316", "f4419", "a4108", "p11927"]
    assert target == pytest.approx(
        [
            0.4628608851379404,
            0.6107707284559742,
            0.3102410962000673,
            0.4231322129263409,
            0.6154445660998761,
            0.7283356828261497,
            0.4278060505702428,
            0.5757158938882767,
        ],
        abs=1e-12,
    )
    edited = fixture()
    edited["draft"]["votes"] = []
    edited["history"][1]["target"] = [1] * 8
    assert portrait(ProfileData.model_validate(edited)) == (target, positive)
    assert portrait(ProfileData.model_validate(empty())) == ([0.5] * 8, [])


@pytest.mark.parametrize(
    ("path", "value"),
    [
        (("boards",), []),
        (("boards", 0, "id"), "new"),
        (("boards", 1, "id"), "main"),
        (("boards", 1, "id"), "bad/key"),
        (("boards", 1, "id"), "x" * 81),
        (("boards", 2, "id"), "shared"),
        (("boards", 2, "name"), "🌅" * 33),
        (("boards", 2, "name"), "\ufeff "),
        (("boards", 0, "name"), "mine"),
        (("boards", 0, "projectOnly"), True),
        (("boards", 1, "projectOnly"), 1),
        (("boards", 1, "projectOnly"), "false"),
        (("boards", 1, "projectOnly"), None),
        (("boards", 1, "project_only"), True),
        (("boards", 0, "ids"), ["f3992", "f3992"]),
        (("draft", "seed"), 2**32),
        (("draft", "seed"), True),
        (("draft", "votes"), fixture()["done"]["votes"]),
        (("done", "votes"), []),
        (("done", "votes", 0, "a"), "f4419"),
        (("done", "votes", 0, "a"), "p11927"),
        (("done", "votes", 0, "choice"), "left"),
        (("done", "cats"), ["fashion", "fashion"]),
        (("hidden",), ["constructor"]),
        (("history", 0, "at"), 0),
        (("history", 1, "at"), None),
        (("history", 1, "at"), 8_640_000_000_000_001),
        (("history", 1, "target"), [True] * 8),
        (("history", 1, "target"), [1.2] * 8),
        (("history", 0, "target"), [0] * 7),
        (("history", 0, "effective"), 0),
        (("history", 0, "ids"), []),
        (("history", 0, "cats"), []),
        (("history",), [fixture()["history"][0]] * 31),
        (("boards",), [empty()["boards"][0]] * 4097),
        (("draft", "votes", 0, "url"), "not-a-photo-id"),
        (("friendCode",), "TD1-1234"),
        (("photo",), "private"),
        (("night",), True),
    ],
)
def test_malformed_or_private_fields_are_rejected(path, value):
    raw = fixture()
    target = raw
    for key in path[:-1]:
        target = target[key]
    target[path[-1]] = value
    with pytest.raises(ValidationError):
        ProfileData.model_validate(raw)


def test_project_board_adds_no_evidence_and_preserves_independent_feedback():
    raw = fixture()
    raw["boards"][1]["projectOnly"] = True
    baseline = fixture()
    del baseline["boards"][1]
    parsed = ProfileData.model_validate(raw)
    assert parsed.model_dump(exclude_defaults=True) == raw
    target, positive = portrait(parsed)
    assert (target, positive) == portrait(ProfileData.model_validate(baseline))
    # Shared photo f13795 has a separate test vote, a4108 is also in Saved.
    assert positive == ["f13795", "f4316", "f4419", "a4108"]
    assert "p11927" not in positive
    neutral = empty()
    neutral["boards"].append(raw["boards"][1])
    assert portrait(ProfileData.model_validate(neutral)) == ([0.5] * 8, [])


def test_profile_roundtrip_and_composite_ownership(conn, user_id, other_id):
    initial = read_profile(conn, user_id)
    assert initial == {
        "revision": 0,
        "updated_at": None,
        "data": None,
        "target": None,
        "positive": [],
    }
    data = ProfileData.model_validate(fixture())
    saved = write_profile(conn, user_id, 0, data)
    assert saved["revision"] == 1
    assert datetime.fromisoformat(saved["updated_at"]).tzinfo is not None
    assert saved["data"] == fixture()
    assert (saved["target"], saved["positive"]) == portrait(data)
    assert read_profile(conn, other_id) == initial
    independent = deepcopy(fixture())
    independent["boards"][1]["name"] = "Another account"
    other_saved = write_profile(
        conn, other_id, 0, ProfileData.model_validate(independent)
    )
    assert read_profile(conn, user_id) == saved
    assert other_saved["data"] == independent

    # Deleting all local data and pushing it intentionally must not resurrect old children.
    clean = write_profile(conn, user_id, 1, ProfileData.model_validate(empty()))
    assert clean["revision"] == 2
    assert clean["data"] == empty()
    assert read_profile(conn, other_id) == other_saved
    for table in (
        "test_sessions",
        "preferences",
        "collection_items",
        "profile_snapshots",
    ):
        count = conn.scalar(
            text(f"SELECT count(*) FROM {table} WHERE user_id=:uid"), {"uid": user_id}
        )
        assert count == 0


def test_stale_device_cannot_overwrite_first_or_later_revisions(conn, user_id):
    old = ProfileData.model_validate(empty())
    latest = ProfileData.model_validate(fixture())
    write_profile(conn, user_id, 0, old)
    newer = write_profile(conn, user_id, 1, latest)
    for stale in (0, 1, 3):
        with pytest.raises(RevisionConflict):
            write_profile(conn, user_id, stale, old)
        assert read_profile(conn, user_id) == newer


def test_draft_with_no_votes_and_transaction_rollback(conn, user_id):
    unstarted = empty()
    unstarted["draft"] = {"seed": 7, "votes": [], "cats": ["photo"]}
    previous = write_profile(conn, user_id, 0, ProfileData.model_validate(unstarted))
    assert previous["data"] == unstarted
    with conn.begin_nested() as savepoint:
        write_profile(conn, user_id, 1, ProfileData.model_validate(fixture()))
        savepoint.rollback()
    assert read_profile(conn, user_id) == previous


def test_concurrent_devices_commit_only_one_whole_revision(engine):
    """Two independent connections race on both initial creation and replacement."""
    uid = uuid4()
    key = {"uid": uid}
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO users(id, username, password_hash) VALUES (:uid, :name, 'unused')"
            ),
            {**key, "name": "race_" + uid.hex[:20]},
        )

    def attempt(revision, raw, barrier):
        try:
            with engine.begin() as conn:
                conn.execute(text("SET LOCAL lock_timeout = '5s'"))
                assert read_profile(conn, uid)["revision"] == revision
                barrier.wait(timeout=10)
                return write_profile(
                    conn, uid, revision, ProfileData.model_validate(raw)
                )
        except RevisionConflict:
            return None

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            for version in (0, 1):
                ready = Barrier(2)
                results = [
                    pool.submit(attempt, version, raw, ready)
                    for raw in (fixture(), empty())
                ]
                values = [f.result(timeout=15) for f in results]
                assert values.count(None) == 1
                winner = next(v for v in values if v is not None)
                assert winner["revision"] == version + 1
                assert winner["data"] in (fixture(), empty())
                with engine.begin() as conn:
                    assert read_profile(conn, uid) == winner
    finally:
        with engine.begin() as conn:
            conn.execute(text("DELETE FROM users WHERE id=:uid"), key)
            assert read_profile(conn, uid)["revision"] == 0


def test_board_annotations_and_layout_roundtrip(conn, user_id):
    original = fixture()
    raw = deepcopy(original)
    raw["boards"][0].update(
        {"note": "🌅" * 140, "tags": ["风格", "📷" * 8], "template": "story"}
    )
    raw["boards"][1].update(
        {
            "note": "蓝调\n街角与光影",
            "template": "grid",
            "layout": [
                [GALLERY_SIZE - 1, 8400, 0, 1600, 10000, 5],
                [0, 0, 0, 2400, 3200, 0],
            ],
        }
    )
    raw["boards"][2].update(
        {
            "tags": ["a", "b", "c", "d", "e", "f", "g", "h"],
            "template": "free",
            "layout": [[i, 0, 0, 1600, 1600, i % 6] for i in range(GALLERY_SIZE)],
        }
    )
    saved = write_profile(conn, user_id, 0, ProfileData.model_validate(raw))
    assert saved["data"] == raw
    assert read_profile(conn, user_id) == saved
    prior = write_profile(conn, user_id, 1, ProfileData.model_validate(original))
    assert prior["data"] == original and prior["target"] == saved["target"]


@pytest.mark.parametrize(
    "field,bad_value",
    [
        ("note", "x" * 281),
        ("note", "🌅" * 141),
        ("note", "\x00"),
        ("tags", list("123456789")),
        ("tags", ["dark", "dark"]),
        ("tags", [" hello"]),
        ("tags", ["🌅" * 9]),
        ("tags", [""]),
        ("tags", ["\x00"]),
        ("tags", ["\ufeff"]),
        ("template", "<script>"),
        ("template", None),
        ("layout", [[0, 0, 0, 1600, 1600]]),
        ("layout", [[0, 0, 0, 1600, 1600, 0]] * 2),
        ("layout", [[GALLERY_SIZE, 0, 0, 1600, 1600, 0]]),
        ("layout", [[0, 0, 0, 1600, 1600, 6]]),
        ("layout", [[0, 0, 0, 1599, 1600, 0]]),
        ("layout", [[0, 0, 8401, 1600, 1600, 0]]),
        ("layout", [[0, -1, 0, 1600, 1600, 0]]),
        ("layout", [[0, 1.1, 0, 1600, 1600, 0]]),
        ("layout", [[False, 0, 0, 1600, 1600, 0]]),
    ],
)
def test_reject_bad_annotation_or_layout(field, bad_value):
    raw = empty()
    raw["boards"][0][field] = bad_value
    with pytest.raises(ValidationError):
        ProfileData.model_validate(raw)


def test_recalibration_preserves_frozen_history_and_user_revision(conn, user_id):
    data = ProfileData.model_validate(fixture())
    saved = write_profile(conn, user_id, 0, data)
    assert refresh_portraits(conn) == 0
    conn.execute(
        text("""
        UPDATE user_profiles SET axes_digest=:old,
            target=array_fill(0.5::float8, ARRAY[8]), positive='{}'
        WHERE user_id=:uid
    """),
        {"uid": user_id, "old": bytes(32)},
    )
    assert read_profile(conn, user_id)["target"] == [0.5] * 8
    assert refresh_portraits(conn) == 1
    assert read_profile(conn, user_id) == saved
    assert refresh_portraits(conn) == 0


def studio_recipe():
    return {
        "axes": [0, 1, 20, 30, 40, 50, 60, 100],
        "diversity": 35,
        "cat": "",
        "ids": ["f3992", "f4419", "f13795", "f4316", "f19780", "a4108"],
        "pinned": ["a4108", "f4419"],
    }


def test_recipe_snapshot_is_independent_of_board_picks(conn, user_id):
    raw = fixture()
    target, positive = portrait(ProfileData.model_validate(raw))
    recipe = studio_recipe()
    raw["boards"][2]["recipe"] = recipe
    first = write_profile(conn, user_id, 0, ProfileData.model_validate(raw))
    assert first["data"] == raw
    assert (first["target"], first["positive"]) == (target, positive)
    assert read_profile(conn, user_id) == first
    # A later change to the board is evidence, the studio snapshot remains intact.
    raw["boards"][2]["ids"] = ["f19780"]
    second = write_profile(conn, user_id, 1, ProfileData.model_validate(raw))
    assert second["data"] == raw
    assert second["positive"] == [*positive, "f19780"]
    assert read_profile(conn, user_id) == second
    del raw["boards"][2]["recipe"]
    final = write_profile(conn, user_id, 2, ProfileData.model_validate(raw))
    assert final["data"] == raw
    assert final["target"] == second["target"]


def test_recipe_accepts_equivalent_numbers_but_only_whole_percentages():
    raw = empty()
    board = raw["boards"][0]
    recipe = studio_recipe()
    for category in ("", *CATEGORIES):
        board["recipe"] = recipe | {
            "cat": category,
            "axes": [0.0, 100.0] * 4,
            "diversity": 70.0,
            "pinned": recipe["ids"],
        }
        parsed = ProfileData.model_validate(raw).boards[0].recipe
        assert parsed is not None and parsed.model_dump() == board["recipe"]
        assert all(type(n) is int for n in [*parsed.axes, parsed.diversity])
    for bad in (True, "25", None, -1, 101, 42.1, float("inf"), float("nan")):
        for override in ({"axes": [50] * 7 + [bad]}, {"diversity": bad}):
            board["recipe"] = recipe | override
            with pytest.raises(ValidationError):
                ProfileData.model_validate(raw)


def test_recipe_requires_exact_shape_and_rejects_invalid_selections():
    raw = empty()
    recipe = studio_recipe()
    for value in (
        None,
        [],
        *({k: v for k, v in recipe.items() if k != omit} for omit in recipe),
        recipe | {"file": "private"},
        recipe | {"axes": [50] * 7},
        recipe | {"axes": [50] * 9},
        recipe | {"cat": "all"},
        recipe | {"cat": None},
        recipe | {"ids": [], "pinned": []},
        recipe | {"ids": [*recipe["ids"], "f4009"]},
        recipe | {"ids": ["unknown"], "pinned": []},
        recipe | {"ids": ["f3992", "f3992"], "pinned": []},
        recipe | {"pinned": ["f3992", "f3992"]},
        recipe | {"pinned": ["f4009"]},
        recipe | {"pinned": ["unknown"]},
    ):
        raw["boards"][0]["recipe"] = value
        with pytest.raises(ValidationError):
            ProfileData.model_validate(raw)


def test_book_and_shortlist_are_editable_without_extra_preferences(conn, user_id, book):
    baseline = fixture()
    source = deepcopy(baseline)
    source["boards"][1].update(book=book, recipe=studio_recipe())
    source["shortlist"] = ["f4316", "a4108", "f3992", "f19780", "a19321", "f4009"]
    first = write_profile(conn, user_id, 0, ProfileData.model_validate(source))
    assert first["data"] == source
    assert (first["target"], first["positive"]) == portrait(
        ProfileData.model_validate(baseline)
    )
    assert read_profile(conn, user_id) == first

    book["order"].reverse()
    book["intro"] = "🌅" * 120
    book["captions"] = {"f13795": "📷" * 60}
    book["theme"] = "night"
    book["cover"].update(
        ids=source["boards"][1]["ids"],
        format="landscape",
        layout="spread",
        position="top",
        align="right",
        focus={"x": 0.377, "y": 0.549, "zoom": 3},
        title="🌅" * 32,
        brand=True,
    )
    source["shortlist"].reverse()
    second = write_profile(conn, user_id, 1, ProfileData.model_validate(source))
    assert second["data"] == source
    assert second["target"] == first["target"]
    assert read_profile(conn, user_id) == second

    cleared = ProfileData.model_validate({**baseline, "shortlist": []})
    assert cleared.model_dump(exclude_defaults=True) == baseline
    final = write_profile(conn, user_id, 2, cleared)
    assert final["data"] == baseline
    assert final["positive"] == first["positive"]


def test_book_page_limit_and_independent_cover(book):
    from backend.catalog import ART

    raw = empty()
    board = raw["boards"][0]
    board["ids"] = [x["id"] for x in ART[:25]]
    board["book"] = book
    book["order"] = board["ids"][:24]
    book["cover"].update(
        ids=[board["ids"][-1]], layout="poster", format="square", align="center"
    )
    book["captions"] = {key: "" for key in book["order"]}
    book["theme"] = "paper"
    assert ProfileData.model_validate(raw).model_dump(exclude_defaults=True) == raw
    book["order"].append(board["ids"][-1])
    with pytest.raises(ValidationError):
        ProfileData.model_validate(raw)


def test_bounded_unique_shortlist():
    for value in (
        None,
        "a4108",
        ["a4108"] * 2,
        ["constructor"],
        ["no-photo"],
        ["f4316", "a4108", "f3992", "f19780", "a19321", "f4009", "f13795"],
    ):
        with pytest.raises(ValidationError):
            ProfileData.model_validate(empty() | {"shortlist": value})


def test_book_and_cover_require_exact_shape(book):
    raw = fixture()
    board = raw["boards"][1]
    for value in (None, [], {}):
        board["book"] = value
        with pytest.raises(ValidationError):
            ProfileData.model_validate(raw)
    board["book"] = book
    for obj in (book, book["cover"], book["cover"]["focus"]):
        for key in list(obj):
            value = obj.pop(key)
            with pytest.raises(ValidationError):
                ProfileData.model_validate(raw)
            obj[key] = value
        obj["extra"] = "private"
        with pytest.raises(ValidationError):
            ProfileData.model_validate(raw)
        del obj["extra"]


@pytest.mark.parametrize(
    "field,invalid",
    [
        ("theme", ["blue", None]),
        ("order", [[], ["p11927"] * 2, ["p11927", "f13795", "f3992"]]),
        (
            "captions",
            [{"a4108": "no page"}, {"p11927": "🌅" * 61}, {"p11927": "A\nB"}, []],
        ),
        ("intro", [None, "a\tb", "🌅" * 121, "A\x00B"]),
        ("cover.ids", [[], ["p11927"] * 2, ["f3992"], ["unknown"]]),
        ("cover.format", ["wide", None]),
        ("cover.layout", ["grid"]),
        ("cover.position", ["middle"]),
        ("cover.align", ["start"]),
        ("cover.paper", ["123456", "#abc", "#000000\n", "#abcdeZ"]),
        ("cover.title", ["🎨" * 33, "A\rB", None]),
        ("cover.subtitle", ["a" * 65, "a\x00b"]),
        ("cover.brand", [1, "false", None]),
        ("cover.focus.x", [True, -0.01, 1.01, float("inf")]),
        ("cover.focus.y", [False, "0.5", float("nan")]),
        ("cover.focus.zoom", [True, 0.999, 3.001, float("-inf")]),
    ],
)
def test_book_limits_and_membership(book, field, invalid):
    raw = fixture()
    raw["boards"][1]["book"] = book
    obj = book
    *path, name = field.split(".")
    for key in path:
        obj = obj[key]
    for value in invalid:
        obj[name] = value
        with pytest.raises(ValidationError):
            ProfileData.model_validate(raw)


def test_folio_edit_shape_and_limits():
    from backend.catalog import ART

    ids = [work["id"] for work in ART[:19]]
    frame = {"x": 0, "y": 100, "zoom": 250, "span": 2}
    value = {
        "title": "画册",
        "name": "",
        "bio": "",
        "paper": "white",
        "layout": "spread",
        "cover": ids[4],
        "coverStyle": "type",
        "frames": {key: frame for key in ids[:18]},
        "sections": [
            {"title": "章节", "ids": ids[n : n + 6]} for n in (0, 6, 12)
        ],
    }
    entry = {"at": 0, "value": value}
    saved = {"id": "folio-1", "updatedAt": 1, "value": value, "versions": [entry]}
    raw = empty()
    view = raw["showcase"] = {"featured": [], "name": "", "bio": "", "folios": [saved]}
    assert ProfileData.model_validate(raw).model_dump(exclude_defaults=True) == raw

    def reject(patch):
        view["folios"] = [{**saved, **patch}]
        with pytest.raises(ValidationError):
            ProfileData.model_validate(raw)

    for key in frame:
        missing = {k: v for k, v in frame.items() if k != key}
        reject({"value": {**value, "frames": {ids[0]: missing}}})
    for key, invalid in (
        ("x", [-1, True, 101, "0", 0.1]),
        ("y", [None, False, -1, 101, 0.5]),
        ("zoom", [True, "100", 99, 120.5, 251]),
        ("span", [False, True, 0, 3, "1", 1.5]),
        ("extra", ["hidden"]),
    ):
        for bad in invalid:
            frames = {ids[0]: {**frame, key: bad}}
            reject({"value": {**value, "frames": frames}})
    for key, invalid in (
        ("cover", [None, ids[18], "unknown", "constructor"]),
        ("coverStyle", [None, "poster"]),
        ("cover_style", ["bleed"]),
        ("layout", ["other"]),
        (
            "frames",
            [
                None,
                [],
                {ids[18]: frame},
                {"constructor": frame},
                {"__proto__": frame},
                {key: frame for key in ids},
            ],
        ),
        ("versions", [[]]),
    ):
        for bad in invalid:
            reject({"value": {**value, key: bad}})
            reject({"versions": [{"at": 0, "value": {**value, key: bad}}]})
    for bad in (None, False, -1, 8_640_000_000_000_001, 0.1, "1"):
        reject({"updatedAt": bad})
        reject({"versions": [{"at": bad, "value": value}]})
    for bad in (
        None,
        {},
        [entry] * 9,
        [{"at": 0}],
        [{"value": value}],
        [{**entry, "other": 0}],
    ):
        reject({"versions": bad})
    reject({"updated_at": 1})
    reject({"__proto__": {}})
    view["folios"] = [{**saved, "id": f"folio-{i}"} for i in range(25)]
    with pytest.raises(ValidationError):
        ProfileData.model_validate(raw)
