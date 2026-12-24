"""PostgreSQL gallery and exact CLIP retrieval. The caller owns the transaction."""

import json
import math
from collections import Counter
from itertools import pairwise
from pathlib import Path
from typing import Literal, get_args

from sqlalchemy import text
from sqlalchemy.engine import Connection

LIB = Path(__file__).resolve().parents[1] / "lib"
# The encoder revision, preprocessing and weights are pinned in scripts/clip_features.py.
MODEL_VERSION = (
    "Xenova/clip-vit-base-patch32@6b7c523703ae26e39be4b03774966f8571c7f523:int8"
)
LICENSE_URL = "https://www.shopify.com/stock-photos/legal/terms"
CC0_URL = "https://creativecommons.org/publicdomain/zero/1.0/"
Category = Literal[
    "photo", "fashion", "space", "architecture", "art", "design", "nature", "life"
]
CATEGORIES = get_args(Category)


def _unit(vector: list[float]) -> list[float]:
    length = math.hypot(*vector)
    if len(vector) != 512 or not length or not math.isfinite(length):
        raise ValueError("Expected a nonzero 512-dimensional CLIP vector")
    return [x / length for x in vector]


def _read(name: str):
    return json.loads((LIB / name).read_text(encoding="utf-8"))


def _semantic_data():
    data = _read("semantic.json")
    for item in data.values():
        item["emb"] = _unit(item["emb"])
    return data


def _concept_vectors():
    # Mirror normalization and common direction removal in lib/gallery.ts.
    vectors = {key: _unit(v) for key, v in _read("prototypes.json").items()}
    center = [sum(axis) / len(vectors) for axis in zip(*vectors.values())]
    return {
        key: _unit([x - y for x, y in zip(v, center)]) for key, v in vectors.items()
    }


# The bundle defines the complete gallery and vocabulary for this app version.
ART = _read("art.json")
GALLERY_SIZE = len(ART)
CATEGORY_COUNTS = Counter(item["cat"] for item in ART)
SEMANTIC = _semantic_data()
PROMPTS = _concept_vectors()
CONCEPT_COUNT = len(PROMPTS)


def _license_url(item: dict) -> str:
    # Older Burst entries have no provider metadata. Other public-domain
    # collections can state the rights on the individual source page.
    if item.get("license") in {"CC0", "CC0 1.0"}:
        return CC0_URL
    if item["url"].startswith("https://www.shopify.com/stock-photos/"):
        return LICENSE_URL
    return item["url"]


def seed_catalog(conn: Connection) -> int:
    """Upsert the bundled gallery and retire stale IDs without deleting user history."""
    art = ART
    features = _read("features.json")
    semantic = SEMANTIC
    prompts = PROMPTS
    ids = [item["id"] for item in art]
    if (
        not ids
        or len(set(ids)) != len(ids)
        or not CATEGORY_COUNTS.keys() <= set(CATEGORIES)
        or set(ids) != features.keys()
        or set(ids) != semantic.keys()
    ):
        raise ValueError("Invalid gallery manifest or incomplete features")

    tags = [
        {"tag": key, "model": MODEL_VERSION, "embedding": json.dumps(v)}
        for key, v in prompts.items()
    ]
    # The gallery and recommendation feed have different stable tie-break orders.
    order = sorted(ids, key=lambda key: math.sin(int(key[1:]) * 13))
    browse = {key: n for n, key in enumerate(order)}
    rows, labels = [], []
    for idx, item in enumerate(art):
        key = item["id"]
        p, s = features[key], semantic[key]
        rows.append(
            {
                **item,
                "title": item.get("title"),
                "source": item.get("source"),
                "license": item.get("license"),
                "license_url": _license_url(item),
                "w": p["w"],
                "h": p["h"],
                "ordinal": idx,
                "browse": browse[key],
                "palette": p["palette"],
                "raw": p["raw"],
                "axes": [*p["pixel"], s["modern"], s["industrial"], s["vivid"]],
                "model": MODEL_VERSION,
                "embedding": json.dumps(s["emb"]),
            }
        )
        for pos, tag in enumerate(s["tags"]):
            if tag not in prompts:
                raise ValueError("Missing concept vector")
            labels.append({"id": key, "tag": tag, "pos": pos})

    conn.execute(
        text("""
        INSERT INTO images (id, category, source_url, credit, license_url,
                            width, height, catalog_order, browse_order, title, source, license)
        VALUES (:id, :cat, :url, :credit, :license_url, :w, :h, :ordinal, :browse,
                :title, :source, :license)
        ON CONFLICT (id) DO UPDATE SET category = excluded.category,
            source_url = excluded.source_url, credit = excluded.credit,
            title = excluded.title, source = excluded.source, license = excluded.license,
            license_url = excluded.license_url, width = excluded.width, height = excluded.height,
            catalog_order = excluded.catalog_order, browse_order = excluded.browse_order,
            active = true
    """),
        rows,
    )
    conn.execute(
        text("""
        INSERT INTO image_features (image_id, palette, raw_pixel, axes)
        VALUES (:id, :palette, :raw, :axes)
        ON CONFLICT (image_id) DO UPDATE SET palette = excluded.palette,
            raw_pixel = excluded.raw_pixel, axes = excluded.axes
    """),
        rows,
    )
    conn.execute(
        text("""
        INSERT INTO image_embeddings (image_id, model_version, embedding)
        VALUES (:id, :model, CAST(:embedding AS vector(512)))
        ON CONFLICT (image_id, model_version) DO UPDATE SET embedding = excluded.embedding
    """),
        rows,
    )
    conn.execute(
        text("""
        INSERT INTO tags (id, model_version, embedding)
        VALUES (:tag, :model, CAST(:embedding AS vector(512)))
        ON CONFLICT (id) DO UPDATE SET model_version = excluded.model_version,
            embedding = excluded.embedding, active = true
    """),
        tags,
    )
    conn.execute(
        text("UPDATE images SET active = false WHERE id <> ALL(:ids)"), {"ids": ids}
    )
    conn.execute(
        text("UPDATE tags SET active = false WHERE id <> ALL(:keys)"),
        {"keys": list(prompts)},
    )
    conn.execute(
        text("DELETE FROM image_tags WHERE image_id = ANY(:ids)"), {"ids": ids}
    )
    conn.execute(
        text("""
        INSERT INTO image_tags (image_id, tag_id, position) VALUES (:id, :tag, :pos)
    """),
        labels,
    )
    return len(rows)


def _options(category, limit, offset=0):
    if category is not None and category not in CATEGORIES:
        raise ValueError("Unknown category")
    if type(limit) is not int or not 1 <= limit <= GALLERY_SIZE:
        raise ValueError("Limit exceeds the available gallery")
    if type(offset) is not int or not 0 <= offset <= GALLERY_SIZE:
        raise ValueError("Invalid offset")


def _fraction(value):
    return type(value) in (int, float) and 0 <= value <= 1


def _keys(values: list[str], maximum: int = GALLERY_SIZE) -> list[str]:
    if (
        not isinstance(values, list)
        or len(values) > maximum
        or any(
            not isinstance(x, str) or not x or len(x) > 80 or "\0" in x for x in values
        )
    ):
        raise ValueError("Invalid list of gallery keys")
    return list(dict.fromkeys(values))


def _query(conn, concepts, image_id, weight):
    keys = _keys(concepts, CONCEPT_COUNT)
    if weight is not None and (len(keys) != 2 or not _fraction(weight)):
        raise ValueError(
            "A mix requires two distinct concepts and a weight between 0 and 1"
        )
    if image_id is not None:
        _keys([image_id])
        if keys:
            raise ValueError("Choose concepts or one gallery image")
        if image_id not in SEMANTIC or not conn.scalar(
            text("""
            SELECT 1 FROM image_embeddings e JOIN images i ON i.id = e.image_id
            WHERE e.image_id = :id AND e.model_version = :model AND i.active
        """),
            {"id": image_id, "model": MODEL_VERSION},
        ):
            raise ValueError("Unknown image")
        return SEMANTIC[image_id]["emb"]
    if not keys:
        return None
    if not set(keys) <= PROMPTS.keys() or conn.scalar(
        text("""
        SELECT count(*) FROM tags
        WHERE active AND model_version = :model AND id = ANY(:keys)
    """),
        {"model": MODEL_VERSION, "keys": keys},
    ) != len(keys):
        raise ValueError("Unknown concept")
    vectors = [PROMPTS[key] for key in keys]
    if weight is not None:
        query = [a * (1 - weight) + b * weight for a, b in zip(*vectors)]
    else:
        query = [sum(axis) for axis in zip(*vectors)]
    return _unit(query)


def _by_similarity(rows, field, references):
    # pgvector uses float32. For near ties, restore the browser's float64
    # dot products before paginating or assigning semantic rank positions.
    ordered = sorted(rows, key=lambda row: -row[field])
    close = {
        row["id"]
        for a, b in pairwise(ordered)
        if a[field] - b[field] < 2e-6
        for row in (a, b)
    }
    if not close:
        return ordered
    vectors = list(references)
    for row in ordered:
        if row["id"] in close:
            candidate = SEMANTIC[row["id"]]["emb"]
            row[field] = max(
                sum(x * y for x, y in zip(ref, candidate)) for ref in vectors
            )
    # Stable sort from the original order, including genuine ties.
    return sorted(rows, key=lambda row: -row[field])


def search(
    conn: Connection,
    *,
    concepts: list[str],
    image_id: str | None,
    category: str | None,
    limit: int,
    offset: int = 0,
    weight: float | None = None,
) -> list[dict]:
    """Cosine similarity in [-1, 1], or zero in default gallery order."""
    _options(category, limit, offset)
    query = _query(conn, concepts, image_id, weight)
    # Rank only IDs and scores across the filtered gallery. Fetch captions,
    # palettes and tags just for the requested page after resolving near ties.
    result = conn.execute(
        text("""
        SELECT i.id, COALESCE(1 - (e.embedding <=> CAST(:query AS vector(512))), 0) AS score
        FROM images i JOIN image_embeddings e ON e.image_id = i.id
        WHERE i.active AND e.model_version = :model
          AND i.id IS DISTINCT FROM CAST(:reference AS text)
          AND (CAST(:category AS text) IS NULL OR i.category = :category)
        ORDER BY i.browse_order, i.id
    """),
        {
            "model": MODEL_VERSION,
            "query": json.dumps(query) if query else None,
            "reference": image_id,
            "category": category,
        },
    )
    ranked = [dict(row) for row in result.mappings()]
    if query:
        ranked = _by_similarity(ranked, "score", [query])
    page = ranked[offset : offset + limit]
    if not page:
        return []
    cards = conn.execute(
        text("""
        SELECT id, cat, url, credit, license_url, title, source, license, w, h, palette, tags
        FROM catalog_cards WHERE id = ANY(:ids)
        """),
        {"ids": [row["id"] for row in page]},
    )
    by_id = {card["id"]: card for card in cards.mappings()}
    return [{**by_id[row["id"]], "score": row["score"]} for row in page]


def _distance(a, b):
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)) / 8)


def _diversify(pool, diversity):
    # Skip the quadratic pairwise pass when only fit matters.
    if not diversity:
        return sorted(pool, key=lambda row: -row["score"])
    # Maximal marginal relevance, using the closest selected work to update novelty.
    d = 0.75 * diversity
    ranked = []
    for row in pool:
        row["nearest"] = 1.0
    while pool:
        top = max(pool, key=lambda r: (1 - d) * r["score"] + d * r["nearest"])
        pool.remove(top)
        ranked.append(top)
        for row in pool:
            row["nearest"] = min(row["nearest"], _distance(row["axes"], top["axes"]))

    return ranked


def _rank(pool, diversity, likes):
    # Full-pool ranks matter for the semantic blend, even for a short first page.
    ranked = _diversify(pool, diversity)
    if likes and diversity < 1:
        semantic = _by_similarity(
            ranked, "semantic", (SEMANTIC[key]["emb"] for key in likes)
        )
        places = {row["id"]: i for i, row in enumerate(semantic)}
        mix = 0.23 * (1 - diversity)
        ranked = [
            row
            for i, row in sorted(
                enumerate(ranked),
                key=lambda pair: pair[0] * (1 - mix) + mix * places[pair[1]["id"]],
            )
        ]
    return ranked


def recommend(
    conn: Connection,
    *,
    target: list[float],
    positive: list[str],
    exclude: list[str],
    diversity: float,
    limit: int,
    category: str | None = None,
) -> list[dict]:
    """Return blended ranks. The score is the eight-axis fit, not the final rank."""
    _options(category, limit)
    if (
        not isinstance(target, list)
        or len(target) != 8
        or not all(map(_fraction, target))
    ):
        raise ValueError("Expected eight normalized preferences")
    if not _fraction(diversity):
        raise ValueError("Diversity must be between 0 and 1")
    likes, blocked = _keys(positive), _keys(exclude)
    ids = set(likes).union(blocked)
    if ids and conn.scalar(
        text("SELECT count(*) FROM images WHERE active AND id = ANY(:ids)"),
        {"ids": list(ids)},
    ) != len(ids):
        raise ValueError("Unknown image")

    result = conn.execute(
        text("""
        SELECT c.id, c.cat, c.url, c.credit, c.license_url,
               c.title, c.source, c.license, c.w, c.h, c.palette, c.tags, c.axes,
               (SELECT MAX(1 - (e.embedding <=> ref.embedding))
                FROM image_embeddings ref
                WHERE ref.model_version = e.model_version
                  AND ref.image_id = ANY(CAST(:likes AS text[]))) AS semantic
        FROM catalog_cards c JOIN image_embeddings e ON e.image_id = c.id
        WHERE e.model_version = :model AND c.id <> ALL(CAST(:blocked AS text[]))
          AND (CAST(:category AS text) IS NULL OR c.cat = :category)
        ORDER BY c.catalog_order, c.id
    """),
        {
            "model": MODEL_VERSION,
            "likes": likes if diversity < 1 else [],
            "blocked": blocked,
            "category": category,
        },
    )
    pool = [dict(row) for row in result.mappings()]
    for row in pool:
        row["score"] = 1 - _distance(row["axes"], target)

    ranked = _rank(pool, diversity, likes)
    return [
        {k: v for k, v in row.items() if k not in ("axes", "semantic", "nearest")}
        for row in ranked[:limit]
    ]
