"""Prepare/check the human review protocol for v4.0; never call a paid API."""
import argparse
import csv
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "docs" / "vision-eval-manifest.csv"
CATS = ("photo", "fashion", "architecture", "space", "art", "design", "nature", "life")
FIELDS = ("id", "category", "asset", "source", "credit", "provider", "model",
          "schema_valid", "returned_tags", "reviewed_tags", "correct_tags", "reviewer", "notes")


def manifest():
    gallery = json.loads((ROOT / "lib/art.json").read_text())
    selected = []
    for cat in CATS:
        rows = sorted((a for a in gallery if a["cat"] == cat),
                      key=lambda a: hashlib.sha256(("vision-eval-v1:"+a["id"]).encode()).hexdigest())[:25]
        if len(rows) != 25:
            raise ValueError(f"Not enough images in {cat}")
        for item in rows:
            asset = f"public/art/{item['id']}.webp"
            if not (ROOT / asset).is_file():
                raise ValueError(f"Missing {asset}")
            selected.append({"id": item["id"], "category": cat, "asset": asset,
                             "source": item["url"], "credit": item["credit"]})
    if len({row["id"] for row in selected}) != 200:
        raise ValueError("Duplicate image IDs")
    return selected


def prepare(path):
    # Do not overwrite review results.
    with path.open("x", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(manifest())


def score(path):
    with path.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    expected = {r["id"]:r for r in manifest()}
    if len(rows) != 200 or len({r["id"] for r in rows}) != 200 or set(r["id"] for r in rows) != set(expected):
        raise ValueError("Expected exactly the 200 manifest IDs")
    providers = {(r["provider"].strip(), r["model"].strip()) for r in rows}
    if len(providers) != 1 or any(not v for v in next(iter(providers))):
        raise ValueError("Review exactly one identified provider/model per CSV")
    valid = reviewed = correct = 0
    for r in rows:
        if r["category"] != expected[r["id"]]["category"] or not r["reviewer"].strip() or r["schema_valid"] not in ("0","1"):
            raise ValueError(f"Incomplete or invalid review: {r['id']}")
        counts = [int(r[k]) for k in ("returned_tags", "reviewed_tags", "correct_tags")]
        total, checked, good = counts
        if r["schema_valid"] == "0":
            if counts != [0,0,0]:
                raise ValueError(f"Invalid schema must have zero tag counts: {r['id']}")
            continue
        if not 1 <= total <= 12 or checked != total or not 0 <= good <= checked:
            raise ValueError(f"Review all emitted tags: {r['id']}")
        valid += 1
        reviewed += checked
        correct += good
    provider, model = next(iter(providers))
    accuracy = correct / reviewed if reviewed else None
    return {"provider":provider, "model":model, "images":len(rows), "valid":valid,
            "schema_rate":valid/len(rows), "reviewed_tags":reviewed, "correct_tags":correct,
            "tag_accuracy":accuracy, "format_goal_met":valid/len(rows)>=.99,
            "tag_goal_met":accuracy is not None and accuracy>=.85}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--prepare", type=Path, metavar="CSV")
    group.add_argument("--score", type=Path, metavar="CSV")
    group.add_argument("--check-manifest", action="store_true")
    args = parser.parse_args()
    try:
        if args.prepare:
            prepare(args.prepare)
        elif args.score:
            print(json.dumps(score(args.score), indent=2, ensure_ascii=False))
        else:
            with MANIFEST.open(encoding="utf-8", newline="") as f:
                supplied = list(csv.DictReader(f))
            assert [{k:r[k] for k in ("id","category","asset","source","credit")} for r in supplied] == manifest()
            print("200 distinct images, 25 per category; manifest matches the current gallery.")
    except (ValueError, OSError, KeyError, AssertionError) as exc:
        parser.exit(1, f"Review error: {exc}\n")
