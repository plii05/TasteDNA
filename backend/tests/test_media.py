import io

import boto3
import fakeredis
import pytest
from botocore.exceptions import EndpointConnectionError
from fastapi import FastAPI
from fastapi.testclient import TestClient
from moto import mock_aws
from PIL import Image

from backend import media

ID = "f3992"
URL = "/api/v1/thumbnails/" + ID
BUCKET = "tastedna-media"


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(media.router)
    with TestClient(app) as client:
        yield client


@pytest.fixture
def services(monkeypatch):
    env = {
        "TD_S3_BUCKET": BUCKET,
        "TD_S3_ACCESS_KEY": "testing",
        "TD_S3_SECRET_KEY": "testing",
        "TD_S3_REGION": "us-east-1",
        "TD_S3_CREATE": "1",
        "TD_REDIS_URL": "redis://localhost:6379",
    }
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv("TD_S3_ENDPOINT", raising=False)
    redis = fakeredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr(media, "queue", lambda: redis)
    with mock_aws():
        s3 = boto3.client("s3", region_name="us-east-1")
        monkeypatch.setattr(media, "store", lambda: s3)
        yield s3, redis


def test_disabled_skips_remote_storage_and_rejects_unknown_images(client, monkeypatch):
    monkeypatch.delenv("TD_REDIS_URL", raising=False)
    monkeypatch.setattr(media, "store", lambda: pytest.fail("S3 should be disabled"))
    assert client.get("/api/v1/thumbnails/nonexistent").status_code == 404
    assert client.get("/api/v1/thumbnails/art.json").status_code == 404
    response = client.get(URL)
    assert response.headers["X-TasteDNA-Image"] == "original"
    assert response.content == media.original(ID).read_bytes()


def test_on_demand_jobs_are_deduplicated_and_private(client, services):
    s3, redis = services
    s3.create_bucket(Bucket=BUCKET)
    for _ in range(2):
        assert client.get(URL).headers["X-TasteDNA-Image"] == "original"
    assert redis.smembers(media.QUEUE) == {ID}
    assert media.process_one()
    assert not media.process_one()
    assert not media.render(ID)
    key = media.thumbnail_key(ID)
    assert s3.list_objects_v2(Bucket=BUCKET)["KeyCount"] == 1
    assert not any(
        grant["Grantee"].get("URI")
        for grant in s3.get_object_acl(Bucket=BUCKET, Key=key)["Grants"]
    )
    response = client.get(URL)
    assert response.headers["Content-Type"] == "image/webp"
    assert response.headers["X-TasteDNA-Image"] == "thumbnail"
    assert response.content != media.original(ID).read_bytes()
    with (
        Image.open(io.BytesIO(response.content)) as image,
        Image.open(media.original(ID)) as source,
    ):
        assert image.format == "WEBP"
        assert max(image.size) == media.EDGE
        assert abs(image.width / image.height - source.width / source.height) < 0.01


def test_bootstrap_and_worker_ignore_unlisted_ids(services):
    s3, redis = services
    media.initialize()
    media.initialize()
    assert redis.smembers(media.QUEUE) == media.IDS
    redis.delete(media.QUEUE)
    redis.sadd(media.QUEUE, "../private")
    assert media.process_one()
    assert s3.list_objects_v2(Bucket=BUCKET)["KeyCount"] == 0


def test_storage_failure_preserves_request_and_job(client, services, monkeypatch):
    s3, redis = services

    def unavailable(**kwargs):
        raise EndpointConnectionError(endpoint_url="http://offline.invalid")

    monkeypatch.setattr(s3, "get_object", unavailable)
    monkeypatch.setattr(s3, "head_object", unavailable)
    assert client.get(URL).content == media.original(ID).read_bytes()
    redis.sadd(media.QUEUE, ID)
    with pytest.raises(EndpointConnectionError):
        media.process_one()
    assert redis.sismember(media.QUEUE, ID)


def test_queue_failure_does_not_break_gallery(client, services, monkeypatch):
    s3, redis = services
    s3.create_bucket(Bucket=BUCKET)

    def unavailable(*args):
        raise media.RedisError("Offline")

    monkeypatch.setattr(redis, "sadd", unavailable)
    response = client.get(URL)
    assert response.status_code == 200
    assert response.headers["X-TasteDNA-Image"] == "original"


def test_quarantine_and_replay(services, monkeypatch):
    _, redis = services
    from backend.jobs import LIMIT, Jobs
    jobs = Jobs(redis, media.QUEUE)
    def fail(_):
        raise OSError("unavailable")
    monkeypatch.setattr(media, "render", fail)
    jobs.enqueue(ID)
    for _ in range(LIMIT):
        with pytest.raises(OSError):
            media.process_one()
    jobs.warm([ID])
    jobs.enqueue(ID)
    assert jobs.status() == {"failed": 1, "pending": 0}
    assert jobs.replay(media.IDS) == 1
    assert jobs.replay(media.IDS) == 0
    monkeypatch.setattr(media, "render", lambda _: True)
    assert media.process_one()
    assert jobs.status() == {"failed": 0, "pending": 0}
    assert not redis.hlen(jobs.attempts)
