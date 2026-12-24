"""Integration checks against PostgreSQL with pgvector, using the current gallery."""

import json
import math
import shutil
import subprocess

import pytest
from sqlalchemy import text

from backend import catalog
from backend.catalog import (
    ART,
    CATEGORIES,
    CC0_URL,
    CONCEPT_COUNT,
    GALLERY_SIZE,
    LIB,
    LICENSE_URL,
    MODEL_VERSION,
    recommend,
    search,
    seed_catalog,
)
from scripts.init_env import ROOT

SEMANTIC = json.loads((LIB / "semantic.json").read_bytes())
FEATURES = json.loads((LIB / "features.json").read_bytes())
BROWSE = sorted((a["id"] for a in ART), key=lambda k: math.sin(int(k[1:]) * 13))


def _search(conn, **params):
    args = {"concepts": [], "image_id": None, "category": None, "limit": 10}
    return search(conn, **(args | params))


def _options(**params):
    args = {
        "target": [0.45, 0.5, 0.65, 0.2, 0.75, 0.5, 0.3, 0.35],
        "positive": ["f3992", "f4419", "f13795"],
        "exclude": ["f3992", "f4419", "f13795", "f4316", "f19780"],
        "diversity": 0.35,
        "limit": 6,
    }
    return args | params


def _recommend(conn, **params):
    return recommend(conn, **_options(**params))


def _ids(rows):
    return [row["id"] for row in rows]


def test_catalog_seed_is_idempotent_and_retains_credits_and_model(conn):
    assert seed_catalog(conn) == GALLERY_SIZE
    assert conn.scalar(text("SELECT count(*) FROM catalog_cards")) == GALLERY_SIZE
    assert conn.scalar(text("SELECT count(*) FROM image_tags")) == 3 * GALLERY_SIZE
    assert conn.scalar(text("SELECT count(*) FROM tags WHERE active")) == CONCEPT_COUNT
    assert (
        conn.scalar(
            text("""
        SELECT count(*) FROM image_embeddings
        WHERE model_version = :model AND vector_dims(embedding) = 512
    """),
            {"model": MODEL_VERSION},
        )
        == GALLERY_SIZE
    )
    assert (
        conn.scalar(
            text("""
        SELECT count(*) FROM catalog_cards WHERE cardinality(axes) = 8
          AND cardinality(palette) = 5 AND cardinality(tags) = 3
          AND url LIKE 'https://%' AND license_url LIKE 'https://%' AND credit <> ''
    """)
        )
        == GALLERY_SIZE
    )


def test_browse_has_deterministic_pages_and_no_vectors_in_payload(conn):
    rows = _search(conn, limit=GALLERY_SIZE)
    assert len(set(_ids(rows))) == GALLERY_SIZE
    assert _ids(rows) == BROWSE
    assert _search(conn, offset=14, limit=10) == rows[14:24]
    assert _search(conn, offset=GALLERY_SIZE) == []
    assert all(row["score"] == 0 for row in rows)
    assert not {"axes", "semantic", "embedding", "nearest"}.intersection(rows[0])
    manifest = {item["id"]: item for item in ART}
    for row in rows:
        item = manifest[row["id"]]
        for key in ("cat", "title", "credit", "source", "license", "url"):
            assert row[key] == item.get(key)
        if item.get("license") in {"CC0", "CC0 1.0"}:
            assert row["license_url"] == CC0_URL
        elif item.get("source", "Burst") == "Burst":
            assert row["license_url"] == LICENSE_URL
        else:
            assert row["license_url"] == item["url"]
        assert row["tags"] == SEMANTIC[row["id"]]["tags"]
        assert row["palette"] == FEATURES[row["id"]]["palette"]


def test_float32_near_ties_resolve_before_pagination(conn, monkeypatch):
    # These two different gallery cosines collapse to the same float32 score.
    # Put the lower one first in browse order so a premature LIMIT is visible.
    reference, lower, higher = BROWSE[:3]
    conn.execute(
        text("UPDATE images SET active = false WHERE id <> ALL(:ids)"),
        {"ids": [reference, lower, higher]},
    )
    for key, score in [(reference, 1), (lower, 0.6), (higher, 0.600000001)]:
        vector = [score, math.sqrt(1 - score**2), *([0] * 510)]
        monkeypatch.setitem(catalog.SEMANTIC[key], "emb", vector)
        conn.execute(
            text("""
                UPDATE image_embeddings SET embedding = CAST(:v AS vector(512))
                WHERE image_id = :id AND model_version = :model
            """),
            {"id": key, "v": json.dumps(vector), "model": MODEL_VERSION},
        )
    first = _search(conn, image_id=reference, limit=1)
    second = _search(conn, image_id=reference, limit=1, offset=1)
    assert _ids(first + second) == [higher, lower]
    assert first[0]["score"] > second[0]["score"]
    assert first + second == _search(conn, image_id=reference)


def test_semantic_filters_weights_offsets_and_exclusions(conn):
    results = _search(conn, concepts=["beach", "sunset"], limit=GALLERY_SIZE)
    assert all(-1 <= item["score"] <= 1 for item in results)
    assert results == sorted(results, key=lambda x: -x["score"])
    filtered = _search(conn, concepts=["beach", "sunset"], category="photo", limit=6)
    assert filtered == [item for item in results if item["cat"] == "photo"][:6]
    similar = _search(conn, image_id="f3992", limit=GALLERY_SIZE)
    assert len(similar) == GALLERY_SIZE - 1 and "f3992" not in _ids(similar)
    assert _search(conn, image_id="f3992", limit=10, offset=8) == similar[8:18]
    mix = ["vintage", "neon"]
    for weight in (0, 1):
        assert _ids(_search(conn, concepts=mix, weight=weight)) == _ids(
            _search(conn, concepts=[mix[weight]])
        )


@pytest.fixture(scope="module")
def browser_orders():
    """Use the shipping frontend for reference orders as the gallery evolves."""
    if not shutil.which("node") or not (ROOT / "node_modules/tsx").is_dir():
        pytest.skip("Run npm ci for TypeScript comparison")
    script = """
        const {all, byId, personalized, byVector, blend, proto} = require('./lib/gallery.ts')
        const options = JSON.parse(require('node:fs').readFileSync(0, 'utf8'))
        const pool = [...all].sort((a,b) => Math.sin(+a.id.slice(1) * 13) - Math.sin(+b.id.slice(1) * 13))
        const ids = xs => xs.map(a=>a.id)
        const feeds = options.map(p => ids(personalized(
          all.filter(a => !p.category || a.cat === p.category),
          p.target, p.positive.map(id=>byId[id]), p.exclude, p.diversity
        )))
        console.log(JSON.stringify({
          feeds,
          beach:ids(byVector(pool, blend(proto.beach, proto.sunset, 0.5))),
          mix:ids(byVector(pool, blend(proto.vintage, proto.neon, 0.4))),
        }))
    """
    return json.loads(
        subprocess.check_output(
            ["node", "--import", "tsx", "-e", script],
            cwd=ROOT,
            input=json.dumps([_options(**p) for p in PARAMS]).encode(),
        )
    )


PARAMS = [
    {},
    {"positive": []},
    *({"category": category} for category in CATEGORIES),
    {"diversity": 0},
    {"diversity": 1},
]


def test_semantic_mixes_match_browser(conn, browser_orders):
    for key, opts in [
        ("beach", {"concepts": ["beach", "sunset"]}),
        ("mix", {"concepts": ["vintage", "neon"], "weight": 0.4}),
    ]:
        assert _ids(_search(conn, limit=GALLERY_SIZE, **opts)) == browser_orders[key]


@pytest.mark.parametrize("index, params", list(enumerate(PARAMS)))
def test_personalized_matches_typescript_for_same_profile(
    conn, browser_orders, index, params
):
    rows = _recommend(conn, limit=GALLERY_SIZE, **params)
    assert _ids(rows) == browser_orders["feeds"][index]
    assert all(0 <= x["score"] <= 1 for x in rows)
    assert all("axes" not in row and "semantic" not in row for row in rows)


def test_exclusions_and_limit_are_applied_at_the_right_stage(conn):
    all_ids = _ids(_search(conn, limit=GALLERY_SIZE))
    assert _recommend(conn, exclude=all_ids) == []
    assert _recommend(conn, limit=2) == _recommend(conn, limit=GALLERY_SIZE)[:2]
    assert (
        len(_recommend(conn, limit=GALLERY_SIZE, positive=[], exclude=[]))
        == GALLERY_SIZE
    )


def test_rejects_ambiguous_invalid_and_unknown_queries(conn):
    for args in [
        {"image_id": "not-found"},
        {"image_id": "f3992", "concepts": ["minimal"]},
        {"concepts": ["beach", "unknown"]},
        {"concepts": ["red"], "weight": 0.1},
        {"concepts": ["red", "blue"], "weight": 1.1},
        {"category": "fish"},
        {"limit": 0},
        {"offset": -1},
        {"limit": GALLERY_SIZE + 1},
        {"offset": GALLERY_SIZE + 1},
    ]:
        with pytest.raises(ValueError):
            _search(conn, **args)
    for args in [
        {"positive": ["unknown"]},
        {"exclude": ["bogus"]},
        {"diversity": math.inf},
        {"diversity": -0.1},
        {"target": [0.5] * 7},
        {"target": [math.nan] * 8},
        {"target": [True] * 8},
        {"category": "none"},
    ]:
        with pytest.raises(ValueError):
            _recommend(conn, **args)
