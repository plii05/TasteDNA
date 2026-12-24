"""Offline, image-only map built from TasteDNA's precomputed CLIP vectors.

Use Python 3.12 and scripts/atlas-requirements.txt in a separate environment.
Run python scripts/atlas.py after regenerating the gallery's CLIP embeddings.
Neither the projection nor these exploratory groups are used for ranking.
"""

import json
import os
from collections import Counter
from pathlib import Path

for name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "NUMBA_NUM_THREADS"):
    os.environ[name] = "1"

import numpy as np
from sklearn.cluster import HDBSCAN
from sklearn.preprocessing import normalize
from umap import UMAP

LIB = Path(__file__).resolve().parents[1] / "lib"


def features():
    manifest = json.loads((LIB / "art.json").read_text(encoding="utf-8"))
    data = json.loads((LIB / "semantic.json").read_text(encoding="utf-8"))
    prompts = json.loads((LIB / "prototypes.json").read_text(encoding="utf-8"))
    ids = [row["id"] for row in manifest]
    if len(set(ids)) != len(ids) or set(ids) != data.keys():
        raise ValueError(
            "Regenerate CLIP features for every image before building the atlas."
        )
    embeddings = normalize(np.array([data[i]["emb"] for i in ids], dtype=np.float64))
    # The first 24 prompt vectors from clip_features.py describe style. Search
    # terms ("chair", "dress", etc.) would make subjects dominate this view.
    words = list(prompts)[:24]
    if words[0] != "minimal" or words[-1] != "bohemian":
        raise ValueError("Review style prompt selection in scripts/atlas.py")
    bank = normalize(np.array([prompts[k] for k in words], dtype=np.float64))
    sim = embeddings @ normalize(bank - bank.mean(axis=0)).T
    style = normalize((sim - sim.mean(axis=0)) / np.maximum(sim.std(axis=0), 0.005))
    raw = normalize(embeddings - embeddings.mean(axis=0))
    weight = 0.8
    vectors = np.hstack((raw * np.sqrt(1 - weight), style * np.sqrt(weight)))
    return ids, data, vectors


def main():
    ids, semantic, matrix = features()
    xy = UMAP(
        n_components=2,
        n_neighbors=12,
        min_dist=0.12,
        metric="cosine",
        random_state=42,
        n_jobs=1,
        compatibility_layout=True,
    ).fit_transform(matrix)
    # Broad regions with 50–70 works hid distinct substyles as the gallery grew.
    # Prefer smaller density clusters for the map, without forcing noise into a group.
    clusters = HDBSCAN(
        min_cluster_size=8, min_samples=4, max_cluster_size=36, copy=False
    ).fit_predict(xy)
    coords = (xy - xy.min(axis=0)) / np.maximum(np.ptp(xy, axis=0), 1e-6)
    if not np.isfinite(coords).all():
        raise ValueError("Non-finite coordinate")
    # Use source tag frequencies to name groups. Noise stays separate instead
    # of forcing every image into a cluster.
    groups = {}
    for cluster in sorted(set(clusters)):
        if cluster < 0:
            continue
        members = [image for image, k in zip(ids, clusters) if cluster == k]
        common = Counter(word for image in members for word in semantic[image]["tags"])
        groups[str(cluster)] = [word for word, _ in common.most_common(2)]
    # Among unassigned works only, flag a possible bridge between two
    # neighboring styles in the original feature space. These cutoffs are
    # navigation heuristics, not confidence scores or new HDBSCAN classes.
    bridges = {}
    if len(groups) >= 2:
        centers = normalize(
            np.stack([matrix[clusters == int(k)].mean(axis=0) for k in groups])
        )
        for idx in np.flatnonzero(clusters == -1):
            sims = matrix[idx] @ centers.T
            first, second = np.argsort(-sims, kind="stable")[:2]
            if sims[second] >= 0.25 and sims[first] - sims[second] <= 0.10:
                bridges[ids[idx]] = [int(first), int(second)]
    result = {
        "groups": groups,
        "bridges": bridges,
        "images": {
            image: {
                "x": round(float(x), 6),
                "y": round(float(y), 6),
                "group": int(cluster),
            }
            for image, (x, y), cluster in zip(ids, coords, clusters)
        },
    }
    dest = LIB / "atlas-data.json"
    dest.write_text(json.dumps(result, separators=(",", ":")) + "\n", encoding="utf-8")
    print(
        f"{len(ids)} images, {len(groups)} groups, {(clusters < 0).sum()} unassigned including {len(bridges)} bridges"
    )


if __name__ == "__main__":
    main()
