"""Multimodal contract, privacy, cost and shared quota tests; no real model calls."""
import base64
import json
import secrets
from decimal import Decimal
from io import BytesIO
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import text

from backend import vision
from backend.main import API, create_app

ROUTE = API + "/vision"


def image(color="orange"):
    output = BytesIO()
    exif = Image.Exif()
    exif[0x010E] = "private metadata"
    Image.new("RGB", (1000, 500), color).save(output, "JPEG", exif=exif)
    return vision.JPEG + base64.b64encode(output.getvalue() + b"private tail").decode()


def submission(**kw):
    return {"images": [image(), image("blue")], "language": "zh", "provider": "openai", "goal": "design",
            "question": "如何统一色彩？", "preference": [0.5] * 8,
            "consent": True, "cache": True, **kw}


def report(count=2, personalized=True):
    return {"images": [
        {"number": i, "composition": "留白", "color": "冷暖对比",
         "lighting": "柔光", "material": "材质不确定", "mood": "宁静",
         "style": "简洁", "tags": ["留白", "柔光"], "strengths": "主体清楚",
         "suggestions": "减少边缘干扰", "preference": "尝试偏好色彩" if personalized else ""}
        for i in range(1, count+1)], "comparison": "冷暖不同" if count > 1 else ""}


def response(provider, data):
    usage = {"input_tokens": 2500, "output_tokens": 500}
    if provider == "openai":
        return {"status": "completed", "output": [{"type": "message", "role": "assistant",
                "content": [{"type": "output_text", "text": json.dumps(data)}]}], "usage": usage}
    return {"stop_reason": "tool_use", "content": [{"type": "tool_use",
            "name": "report_vision", "input": data}], "usage": usage}


def config(provider="openai"):
    return vision.Settings(provider=provider, model="test-model",
         key=vision.SecretStr("test-only-key"), daily_limit=60,
         input_rate=Decimal("2"), output_rate=Decimal("8"))


@pytest.mark.parametrize("provider", ["openai", "anthropic"])
def test_provider_contract(provider, monkeypatch):
    gateway = MagicMock()
    monkeypatch.setattr(vision, "HTTPSConnection", gateway)
    res = gateway.return_value.getresponse.return_value.__enter__.return_value
    res.status = 200
    res.read.return_value = json.dumps(response(provider, report())).encode()
    data = vision.Submission.model_validate(submission())
    cleaned = [vision._jpeg(i) for i in data.images]
    parsed, usage = vision.exchange(data, cleaned, config(provider))
    assert parsed == report()
    assert usage == {"input_tokens": 2500, "output_tokens": 500, "estimated_usd": .009}
    host = "api.openai.com" if provider == "openai" else "api.anthropic.com"
    gateway.assert_called_once_with(host, timeout=35)
    call = gateway.return_value.request.call_args
    payload = json.loads(call.kwargs["body"])
    assert "test-only-key" not in call.kwargs["body"].decode()
    if provider == "openai":
        assert call.args == ("POST", "/v1/responses")
        assert payload["text"]["format"]["strict"] and not payload["store"]
        encoded = [p["image_url"][len(vision.JPEG):] for p in payload["input"][0]["content"]
                   if p["type"] == "input_image"]
    else:
        assert call.args == ("POST", "/v1/messages")
        assert payload["tool_choice"]["name"] == "report_vision"
        encoded = [p["source"]["data"] for p in payload["messages"][0]["content"] if p["type"] == "image"]
    assert len(encoded) == 2
    for content in encoded:
        raw = base64.b64decode(content)
        assert b"private" not in raw
        with Image.open(BytesIO(raw)) as pic:
            assert pic.size == (960, 480)
            assert not pic.getexif()


@pytest.mark.parametrize("kind", ["reorder", "missing", "extra", "empty_compare", "no_preference", "wrong_tag", "secret"])
def test_reject_invalid_report(kind):
    data = report()
    if kind == "reorder": data["images"].reverse()
    if kind == "missing": del data["images"][0]["mood"]
    if kind == "extra": data["images"][0]["score"] = 100
    if kind == "empty_compare": data["comparison"] = ""
    if kind == "no_preference": data["images"][0]["preference"] = ""
    if kind == "wrong_tag": data["images"][0]["tags"] = [42]
    if kind == "secret": data["images"][0]["style"] = "test-only-key"
    with pytest.raises(ValueError):
        vision.parse(response("openai", data), config(), 2, True)


def test_single_without_preference_and_unknown_cost():
    conf = config().model_copy(update={"output_rate": None})
    data = report(1, False)
    parsed, usage = vision.parse(response("openai", data), conf, 1, False)
    assert parsed == data and usage["estimated_usd"] is None


def test_cache_scope_and_expiration(monkeypatch):
    tick = [100.]
    monkeypatch.setattr(vision, "monotonic", lambda: tick[0])
    cache = vision.ReportCache()
    data = vision.Submission.model_validate(submission())
    cleaned = data.images
    key = vision.cache_key("owner-a", data, cleaned, config())
    cache.put(key, report())
    assert cache.get(key) == report()
    assert not cache.get(vision.cache_key("owner-b", data, cleaned, config()))
    assert not cache.get(vision.cache_key("owner-a", data, cleaned[::-1], config()))
    assert not cache.get(vision.cache_key("owner-a", data, cleaned, config("anthropic")))
    tick[0] += vision.CACHE_TTL
    assert cache.get(key) is None


@pytest.mark.parametrize("kind, status", [("timeout",504), ("quota",429), ("redirect",502), ("malformed",502), ("refusal",502)])
def test_provider_failure(monkeypatch, kind, status):
    gateway = MagicMock()
    monkeypatch.setattr(vision, "HTTPSConnection", gateway)
    conn = gateway.return_value
    res = conn.getresponse.return_value.__enter__.return_value
    res.status = 200
    if kind == "timeout": conn.getresponse.side_effect = TimeoutError("test-only-key")
    if kind == "quota": res.status = 429
    if kind == "redirect": res.status = 307
    if kind == "malformed": res.read.return_value = b"not json"
    if kind == "refusal": res.read.return_value = b'{"status":"completed","output":[]}'
    data = vision.Submission.model_validate(submission())
    with pytest.raises(HTTPException) as error:
        vision.exchange(data, data.images, config())
    assert error.value.status_code == status
    assert "test-only-key" not in str(error.value)
    conn.request.assert_called_once()
    conn.close.assert_called_once()


@pytest.fixture
def browser(engine, monkeypatch, tmp_path):
    monkeypatch.setenv("TD_VISION_ENABLED", "true")
    monkeypatch.setenv("TD_VISION_PROVIDER", "openai")
    monkeypatch.setenv("TD_VISION_MODEL", "test-model")
    monkeypatch.setenv("TD_VISION_API_KEY", "test-only-key")
    monkeypatch.setenv("TD_VISION_INPUT_USD_PER_MTOK", "2")
    monkeypatch.setenv("TD_VISION_OUTPUT_USD_PER_MTOK", "8")
    monkeypatch.setenv("TD_ALLOW_REGISTRATION", "true")
    monkeypatch.setenv("TD_VISION_DAILY_LIMIT", "60")
    fake = MagicMock(return_value=(report(), {"input_tokens": 2500, "output_tokens": 500, "estimated_usd": .009}))
    monkeypatch.setattr(vision, "exchange", fake)
    (tmp_path / "index.html").write_text("<html><head></head></html>")
    username = "vision_" + uuid4().hex[:15]
    with TestClient(create_app(engine, static_dir=tmp_path), base_url="https://tastedna.test",
                    headers={"X-TasteDNA": "1"}, client=(username, 5000)) as client:
        try:
            yield client, fake, username
        finally:
            with engine.begin() as conn:
                conn.execute(text("DELETE FROM users WHERE username=:name"), {"name": username})
                conn.execute(text("DELETE FROM auth_limits WHERE bucket LIKE 'vision:%'"))


def signin(client, username):
    r = client.post(API + "/register", json={"username": username,"password": secrets.token_urlsafe(20)})
    assert r.status_code == 201
    client.headers["X-Profile-Owner"] = r.json()["user"]["id"]
    return r.json()["user"]["id"]


def test_permission_cost_cache_and_limits(browser, engine):
    client, fake, username = browser
    assert "vision-openai" in client.get("/").text
    assert "test-only-key" not in client.get("/").text
    assert client.post(ROUTE, json=submission()).status_code == 401
    uid = signin(client, username)
    assert client.post(ROUTE, json=submission(consent=False)).status_code == 403
    assert client.post(ROUTE, json=submission(), headers={"X-Profile-Owner":"other"}).status_code == 403
    assert client.post(ROUTE, json=submission(), headers={"Sec-Fetch-Site":"cross-site"}).status_code == 403
    assert client.post(ROUTE, json=submission(preference=[0.5])).status_code == 422
    assert client.post(ROUTE, json=submission(images=[])).status_code == 422
    assert client.post(ROUTE, json=submission(model="other")).status_code == 422
    assert client.post(ROUTE, json=submission(provider="anthropic")).status_code == 409
    fake.assert_not_called()
    first = client.post(ROUTE, json=submission())
    assert first.status_code == 200, first.text
    assert first.json()["schema"] == vision.SCHEMA_VERSION == "vision-1"
    assert first.headers["cache-control"] == "no-store"
    assert not first.json()["cached"]
    assert first.json()["daily"]["calls"] == 1
    second = client.post(ROUTE, json=submission())
    assert second.json()["cached"] and second.json()["daily"]["cache_hits"] == 1
    assert second.json()["schema"] == first.json()["schema"]
    assert second.json()["usage"]["estimated_usd"] == 0
    third = client.post(ROUTE, json=submission(cache=False))
    assert not third.json()["cached"] and third.json()["daily"]["calls"] == 2
    assert third.json()["daily"]["estimated_usd"] == .018
    assert client.post(ROUTE, json=submission()).status_code == 429
    assert fake.call_count == 2
    assert client.get(API + "/profile").json()["data"] is None
    with engine.begin() as conn:
        row = conn.execute(text("SELECT calls, cache_hits,input_tokens FROM vision_usage WHERE user_id=:u"), {"u":uid}).one()
        assert row == (2,1,5000)


def test_failure_then_invalid_image(browser):
    client, fake, username = browser
    signin(client, username)
    fake.side_effect = HTTPException(502, "vision_unavailable")
    assert client.post(ROUTE, json=submission()).status_code == 502
    fake.side_effect = None
    assert client.post(ROUTE, json=submission(images=["https://example.com/photo.jpg"])).status_code == 422
    result = client.post(ROUTE, json=submission())
    assert result.json()["daily"]["failed"] == 1
    assert result.json()["daily"]["unknown_cost_calls"] == 1
    assert fake.call_count == 2


def test_disabled_config(monkeypatch):
    monkeypatch.setenv("TD_VISION_ENABLED", "true")
    monkeypatch.setenv("TD_VISION_MODEL", "test-model")
    monkeypatch.setenv("TD_VISION_API_KEY", "test-only-key")
    monkeypatch.setenv("TD_VISION_PROVIDER", "unknown")
    assert vision.settings() is None
    monkeypatch.setenv("TD_VISION_PROVIDER", "openai")
    monkeypatch.setenv("TD_VISION_INPUT_USD_PER_MTOK", "NaN")
    assert vision.settings() is None
