"""Exercise the self-hosted opt-in flow with PostgreSQL and a fake upstream."""

import base64
import json
import secrets
from hashlib import sha256
from io import BytesIO
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import text

from backend import advisor
from backend.main import API, create_app

ROUTE = API + "/advisor"


def image(side=64):
    output = BytesIO()
    pic = Image.new("RGB", (side, side // 2), "orange")
    metadata = Image.Exif()
    metadata[0x010E] = "private metadata"
    pic.save(output, "JPEG", exif=metadata)
    return advisor.JPEG + base64.b64encode(output.getvalue() + b"private data").decode()


def submission(**kw):
    return {
        "image": image(),
        "language": "zh",
        "goal": "light",
        "question": "如何保留天空细节？",
        "context": "偏好暖色",
        "consent": True,
        **kw,
    }


@pytest.fixture
def upstream(monkeypatch):
    monkeypatch.setenv("TD_ADVISOR_ENABLED", "true")
    monkeypatch.setenv("TD_ADVISOR_MODEL", "example-model")
    monkeypatch.setenv("TD_OPENAI_API_KEY", "test-server-only")
    gateway = MagicMock()
    monkeypatch.setattr(advisor, "HTTPSConnection", gateway)
    response = gateway.return_value.getresponse.return_value.__enter__.return_value
    response.status = 200
    response.read.return_value = json.dumps(
        {
            "status": "completed",
            "output": [
                {"type": "reasoning"},
                {
                    "type": "message",
                    "role": "assistant",
                    "content": [{"type": "output_text", "text": "  试试侧光。  "}],
                },
            ],
        }
    ).encode()
    return gateway, response


@pytest.fixture
def browser(engine, tmp_path, monkeypatch, upstream):
    (tmp_path / "index.html").write_text("<html><head></head></html>")
    monkeypatch.setenv("TD_ALLOW_REGISTRATION", "true")
    monkeypatch.setenv("TD_ACTIVITY_LOGS", "false")
    monkeypatch.delenv("TD_REDIS_URL", raising=False)
    name = "advisor_" + uuid4().hex[:15]
    with TestClient(
        create_app(engine, static_dir=tmp_path),
        base_url="https://tastedna.test",
        headers={"X-TasteDNA": "1"},
        client=(name, 5000),
    ) as client:
        try:
            yield client, name
        finally:
            with engine.begin() as conn:
                conn.execute(
                    text("DELETE FROM users WHERE username=:name"), {"name": name}
                )
                conn.execute(
                    text(
                        "DELETE FROM auth_limits WHERE bucket LIKE 'advisor:%' OR bucket=:k"
                    ),
                    {"k": sha256(name.encode()).hexdigest()},
                )


def sign_in(browser):
    client, name = browser
    r = client.post(
        API + "/register",
        json={"username": name, "password": secrets.token_urlsafe(20)},
    )
    assert r.status_code == 201
    client.headers["X-Profile-Owner"] = r.json()["user"]["id"]
    return client


@pytest.mark.parametrize(
    "key", ["TD_ADVISOR_ENABLED", "TD_ADVISOR_MODEL", "TD_OPENAI_API_KEY"]
)
def test_disabled_when_configuration_incomplete(
    engine, monkeypatch, tmp_path, upstream, key
):
    monkeypatch.delenv(key)
    (tmp_path / "index.html").write_text("<head></head>")
    with TestClient(
        create_app(engine, static_dir=tmp_path), headers={"X-TasteDNA": "1"}
    ) as client:
        assert "advisor" not in client.get("/").text
        assert client.post(ROUTE, json=submission()).status_code == 404
    upstream[0].assert_not_called()


def test_no_upload_without_owner_and_consent(browser, upstream):
    client, _ = browser
    assert client.post(ROUTE, json=submission()).status_code == 401
    client = sign_in(browser)
    for headers in (
        {"X-TasteDNA": "0"},
        {"sec-fetch-site": "cross-site"},
        {"X-Profile-Owner": "other"},
    ):
        assert client.post(ROUTE, json=submission(), headers=headers).status_code == 403
    assert (
        client.post(ROUTE, json=submission(consent=False)).json()["detail"]
        == "consent_required"
    )
    for patch in (
        {"consent": 1},
        {"model": "other"},
        {"goal": "art"},
        {"question": "q" * 241},
        {"context": "x" * 901},
        {"language": "es"},
        {"image": "A" * (advisor.MAX_IMAGE + 1)},
    ):
        result = client.post(ROUTE, json=submission(**patch))
        assert result.status_code == 422
        assert result.json() == {"detail": "invalid_input"}
    assert (
        client.post(ROUTE, json=submission(image="X" * advisor.MAX_BODY)).status_code
        == 413
    )
    upstream[0].assert_not_called()


def test_critique_and_scrubbing(browser, upstream):
    gateway, _ = upstream
    client = sign_in(browser)
    html = client.get("/").text
    assert 'content="sync advisor"' in html
    assert "test-server-only" not in html
    assert "test-server-only" not in client.get("/api/openapi.json").text
    data = submission(image=image(1280))
    answer = client.post(ROUTE, json=data)
    assert answer.json() == {"critique": "试试侧光。"}
    assert answer.headers["cache-control"] == "no-store"
    gateway.assert_called_once_with("api.openai.com", timeout=30)
    call = gateway.return_value.request.call_args
    assert call.args == ("POST", "/v1/responses")
    assert call.kwargs["headers"]["Authorization"] == "Bearer test-server-only"
    body = call.kwargs["body"]
    assert browser[1].encode() not in body
    payload = json.loads(body)
    assert payload["store"] is False and payload["model"] == "example-model"
    question, photo = payload["input"][0]["content"]
    assert json.loads(question["text"])["question"] == data["question"]
    jpeg = base64.b64decode(photo["image_url"][len(advisor.JPEG) :])
    assert b"private" not in jpeg
    with Image.open(BytesIO(jpeg)) as cleaned:
        assert cleaned.size == (960, 480)
        assert not cleaned.getexif()
    assert client.get(API + "/profile").json()["data"] is None


def test_invalid_images_and_persistent_throttle(browser, upstream):
    client = sign_in(browser)
    for url in ("https://example.org/a.jpg", advisor.JPEG + "AAAAA", image(2049)):
        response = client.post(ROUTE, json=submission(image=url))
        assert response.status_code == 422
        assert response.json()["detail"] == "invalid_image"
    response = client.post(ROUTE, json=submission())
    assert response.status_code == 429 and response.headers["retry-after"] == "60"
    upstream[0].assert_not_called()


@pytest.mark.parametrize(
    "mode,code",
    [
        ("timeout", 504),
        ("quota", 429),
        ("redirect", 502),
        ("upstream", 502),
        ("blocked", 502),
        ("malformed", 502),
        ("size", 502),
        ("truncated", 502),
    ],
)
def test_provider_failures_are_generic_and_never_retried(upstream, mode, code):
    conn, response = upstream
    if mode == "timeout":
        conn.return_value.getresponse.side_effect = TimeoutError("test-server-only")
    elif mode in {"quota", "redirect", "upstream"}:
        response.status = {"quota": 429, "redirect": 307, "upstream": 401}[mode]
    elif mode == "blocked":
        response.read.return_value = b'{"status":"completed","output":[]}'
    elif mode == "malformed":
        response.read.return_value = b"test-server-only"
    elif mode == "size":
        response.read.return_value = b"a" * (advisor.MAX_RESPONSE + 1)
    else:
        response.read.return_value = b'{"status":"incomplete","output":[]}'
    with pytest.raises(HTTPException) as exc:
        advisor._exchange(advisor.settings(), b"{}")
    assert exc.value.status_code == code and "test-server-only" not in str(exc.value)
    conn.return_value.request.assert_called_once()
    conn.return_value.close.assert_called_once()
