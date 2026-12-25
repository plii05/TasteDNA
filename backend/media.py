"""Optional thumbnail delivery and worker for the bundled public gallery only."""

import argparse
import json
import io
import logging
import os
import time
from functools import lru_cache
from hashlib import sha256
from pathlib import Path

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response
from PIL import Image, ImageOps
from redis import Redis
from redis.backoff import NoBackoff
from redis.exceptions import RedisError
from redis.retry import Retry

from .jobs import Jobs
from .catalog import ART as MANIFEST

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "public" / "art"
IDS = frozenset(row["id"] for row in MANIFEST)
EDGE = 400
QUEUE = "tastedna:thumbnails:v1"
MAX_BYTES = 1_048_576
S3_ERRORS = (BotoCoreError, ClientError, OSError, ValueError)
MISSING = {"404", "NoSuchKey", "NotFound", "NoSuchBucket"}
router = APIRouter(prefix="/api/v1", tags=["gallery"])
logger = logging.getLogger("tastedna.media")


def enabled() -> bool:
    return all(
        os.getenv(key)
        for key in (
            "TD_REDIS_URL",
            "TD_S3_BUCKET",
            "TD_S3_ACCESS_KEY",
            "TD_S3_SECRET_KEY",
        )
    )


@lru_cache(maxsize=1)
def queue() -> Redis:
    return Redis.from_url(
        os.environ["TD_REDIS_URL"],
        decode_responses=True,
        socket_connect_timeout=1,
        socket_timeout=1,
        retry=Retry(NoBackoff(), 0),
    )


@lru_cache(maxsize=1)
def store():
    # Explicit credentials only. Never query instance metadata or use a developer's defaults.
    return boto3.session.Session().client(
        "s3",
        endpoint_url=os.getenv("TD_S3_ENDPOINT") or None,
        region_name=os.getenv("TD_S3_REGION", "us-east-1"),
        aws_access_key_id=os.environ["TD_S3_ACCESS_KEY"],
        aws_secret_access_key=os.environ["TD_S3_SECRET_KEY"],
        config=Config(
            connect_timeout=1,
            read_timeout=2,
            retries={"total_max_attempts": 1},
            s3={"addressing_style": "path"},
        ),
    )


def original(image_id: str) -> Path:
    if image_id not in IDS:
        raise ValueError("Unknown gallery ID")
    return ART / f"{image_id}.webp"


@lru_cache(maxsize=len(IDS))
def thumbnail_key(image_id: str) -> str:
    # Assets are immutable during an app release. A new build with changed bytes gets a new key.
    fingerprint = sha256(original(image_id).read_bytes()).hexdigest()[:24]
    return f"gallery/v1/{EDGE}/{image_id}-{fingerprint}.webp"


def _missing(exc: ClientError) -> bool:
    return exc.response["Error"]["Code"] in MISSING


def _read(image_id: str) -> bytes | None:
    try:
        obj = store().get_object(
            Bucket=os.environ["TD_S3_BUCKET"], Key=thumbnail_key(image_id)
        )
    except ClientError as exc:
        if not _missing(exc):
            raise
        try:
            Jobs(queue(), QUEUE).enqueue(image_id)
        except (RedisError, ValueError, OSError):
            pass  # Degraded mode still serves the bundled original.
        return None
    with obj["Body"] as stream:
        body = stream.read(MAX_BYTES + 1)
    if len(body) <= MAX_BYTES and body[:4] == b"RIFF" and body[8:12] == b"WEBP":
        return body
    return None


@router.get(
    "/thumbnails/{image_id}",
    response_class=Response,
    responses={
        200: {"content": {"image/webp": {}}},
        404: {"description": "Unknown image"},
    },
)
def thumbnail(image_id: str) -> Response:
    if image_id not in IDS or not original(image_id).is_file():
        raise HTTPException(status_code=404, detail="Unknown gallery image")
    headers = {"X-Content-Type-Options": "nosniff"}
    if enabled():
        try:
            body = _read(image_id)
        except S3_ERRORS:
            body = None
        if body:
            headers.update(
                {
                    "Cache-Control": "public, max-age=3600",
                    "X-TasteDNA-Image": "thumbnail",
                }
            )
            return Response(body, media_type="image/webp", headers=headers)
    headers.update(
        {"Cache-Control": "public, max-age=30", "X-TasteDNA-Image": "original"}
    )
    return FileResponse(original(image_id), media_type="image/webp", headers=headers)


def render(image_id: str) -> bool:
    """Repeated jobs are safe: one object per gallery ID, source digest and transform."""
    source = original(image_id)
    dest = {"Bucket": os.environ["TD_S3_BUCKET"], "Key": thumbnail_key(image_id)}
    try:
        store().head_object(**dest)
        return False
    except ClientError as exc:
        if not _missing(exc):
            raise
    with Image.open(source) as image:
        resized = ImageOps.exif_transpose(image)
        resized.thumbnail((EDGE, EDGE), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        resized.save(buf, format="WEBP", quality=78, method=4)
    store().put_object(**dest, Body=buf.getvalue(), ContentType="image/webp")
    return True


def initialize() -> None:
    """Prewarm the fixed gallery on startup, including jobs interrupted by a restart."""
    bucket = os.environ["TD_S3_BUCKET"]
    if os.getenv("TD_S3_CREATE") == "1":
        try:
            store().head_bucket(Bucket=bucket)
        except ClientError as exc:
            if not _missing(exc):
                raise
            region = os.getenv("TD_S3_REGION", "us-east-1")
            options = (
                {}
                if region == "us-east-1"
                else {"CreateBucketConfiguration": {"LocationConstraint": region}}
            )
            store().create_bucket(Bucket=bucket, **options)
    Jobs(queue(), QUEUE).warm(IDS)


def process_one() -> bool:
    return Jobs(queue(), QUEUE).process(IDS, render, S3_ERRORS)


def main() -> None:
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--status", action="store_true")
    group.add_argument("--retry-failed", action="store_true")
    args = parser.parse_args()
    if not enabled():
        raise SystemExit("Missing thumbnail worker configuration. See docs/media.md.")
    if args.status or args.retry_failed:
        jobs = Jobs(queue(), QUEUE)
        replayed = jobs.replay(IDS) if args.retry_failed else 0
        print(json.dumps({**jobs.status(), "replayed": replayed}))
        return
    ready, delay = False, 1
    while True:
        try:
            if not ready:
                initialize()
                ready = True
            if not process_one():
                time.sleep(1)
            delay = 1
        except (*S3_ERRORS, RedisError) as exc:
            if isinstance(exc, RedisError):
                ready = False  # Restore interrupted jobs after Redis recovers.
            logger.warning("Thumbnail retry in %ds (%s)", delay, type(exc).__name__)
            time.sleep(delay)
            delay = min(30, delay * 2)


if __name__ == "__main__":
    main()
