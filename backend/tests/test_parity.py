"""Compare the current TypeScript implementation with the real PostgreSQL queries."""

import json
import shutil
import subprocess

import pytest

from backend import catalog
from backend.profiles import ProfileData, read_profile, write_profile
from scripts.init_env import ROOT


@pytest.fixture(scope="module")
def browser_results():
    if not shutil.which("node") or not (ROOT / "node_modules/tsx").is_dir():
        pytest.skip("Run npm ci to include cross-stack parity tests")
    return json.loads(
        subprocess.check_output(
            ["node", "--import", "tsx", "scripts/parity.ts"], cwd=ROOT
        )
    )


def test_all_image_and_concept_rankings(conn, browser_results):
    cases = browser_results["cases"]
    assert len(cases) == catalog.GALLERY_SIZE + catalog.CONCEPT_COUNT
    for case in cases:
        cards = catalog.search(
            conn,
            concepts=case["concepts"],
            image_id=case["image_id"],
            category=None,
            limit=catalog.GALLERY_SIZE,
        )
        assert [r["id"] for r in cards] == case["expected"], (
            case["concepts"],
            case["image_id"],
        )


def test_backup_roundtrip_and_recommendations(conn, user_id, browser_results):
    profiles = browser_results["profiles"]
    selections = [p["data"]["done"]["cats"] for p in profiles]
    assert list(catalog.CATEGORIES) in selections
    assert list(catalog.CATEGORIES[4:]) in selections
    for revision, p in enumerate(profiles):
        write_profile(conn, user_id, revision, ProfileData.model_validate(p["data"]))
        restored = read_profile(conn, user_id)
        assert restored["data"] == p["data"]
        assert restored["target"] == pytest.approx(p["target"], abs=1e-12)
        assert restored["positive"] == p["ids"]
        for feed in p["feeds"]:
            results = catalog.recommend(
                conn,
                target=restored["target"],
                positive=restored["positive"],
                exclude=p["blocked"],
                diversity=feed["diversity"],
                limit=catalog.GALLERY_SIZE,
            )
            assert [r["id"] for r in results] == feed["expected"], (
                revision,
                feed["diversity"],
            )
