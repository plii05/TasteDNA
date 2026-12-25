"""Provider contract tests. No credentials, database or outbound calls required."""
import json
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError

from backend import vision, creative_ai as ai


def config(provider):
    return vision.Settings(provider=provider, model="test-model",
                           key=vision.SecretStr("test-only-key"), daily_limit=20)


def brief(provider="openai", consent=True):
    return ai.Brief(brief="蓝色海岸", format="poster", language="zh",
                    provider=provider, consent=consent)


def plans():
    return {"plans": [dict(layout=i, title="听潮", subtitle="一封来自海边的信",
                           accent="#B45823", paper="#fefffa", focus_x=50,
                           focus_y=35, zoom=112, serif=False, center=True)
                      for i in (1, 2, 3)]}


class CreativeContract(unittest.TestCase):
    def test_strict_submission(self):
        for update in ({"brief": ""}, {"brief": "x"*241}, {"consent": 1},
                       {"images": []}, {"profile": [0.5]*8}, {"format": "other"}):
            with self.assertRaises(ValidationError):
                ai.Brief.model_validate({**brief().model_dump(), **update})

    def test_reject_partial_or_unusable_output(self):
        for update in ({"layout": 2}, {"zoom": 175}, {"serif": 0}, {"center": None},
                       {"focus_y": -1}, {"title": "  "}, {"accent": "url(red)"},
                       {"subtitle": "x"*101}, {"title": "test-only-key"}, {"url": "x"}):
            obj = plans()
            obj["plans"][0].update(update)
            with self.assertRaises(ValueError):
                ai.validated(obj, "test-only-key")

    def test_both_adapters_use_only_brief(self):
        for provider in ("openai", "anthropic"):
            settings = config(provider)
            job = brief(provider)
            host, route, _, payload = vision._payload(job, ["not an image"], settings)
            wire = json.dumps(payload, ensure_ascii=False)
            self.assertIn(job.brief, wire)
            self.assertNotIn("not an image", wire)
            self.assertNotIn("test-only-key", wire)
            self.assertIn("design_plans", wire)
            if provider == "openai":
                self.assertFalse(payload["store"])
                self.assertEqual(host, "api.openai.com")
                result = {"status": "completed", "output": [{"type": "message",
                    "role": "assistant", "content": [{"type": "output_text",
                    "text": json.dumps(plans())}]}]}
            else:
                self.assertEqual(host, "api.anthropic.com")
                result = {"stop_reason": "tool_use", "content": [{"type": "tool_use",
                          "name": "design_plans", "input": plans()}]}
            with patch.object(vision, "HTTPSConnection") as conn:
                response = conn.return_value.getresponse.return_value.__enter__.return_value
                response.status = 200
                response.read.return_value = json.dumps(result).encode()
                value, usage = vision.exchange(job, [], settings)
                self.assertEqual(value, plans())
                self.assertIsNone(usage["estimated_usd"])
                conn.return_value.close.assert_called_once()
                response.read.return_value = b'{}'
                with self.assertRaises(HTTPException) as raised:
                    vision.exchange(job, [], settings)
                self.assertEqual(raised.exception.status_code, 502)

    def test_authorization_consent_and_provider(self):
        with patch.object(vision, "authorize") as auth, patch.object(vision, "exchange") as call:
            for job, settings, code in (
                (brief(), None, 404),
                (brief(consent=False), config("openai"), 403),
                (brief(), config("anthropic"), 409),
            ):
                with self.assertRaises(HTTPException) as raised:
                    vision.design_plans(None, None, job, settings)
                self.assertEqual(raised.exception.status_code, code)
            auth.assert_not_called()
            call.assert_not_called()
            auth.side_effect = HTTPException(401, "login_required")
            with self.assertRaises(HTTPException) as raised:
                vision.design_plans(None, None, brief(), config("openai"))
            self.assertEqual(raised.exception.status_code, 401)
            call.assert_not_called()

    def test_accounting_includes_failures_but_never_stores_text(self):
        with patch.object(vision, "authorize", return_value=1), patch.object(
            vision, "exchange", return_value=(plans(), {"estimated_usd": None})
        ) as call, patch.object(vision, "record") as record:
            response = vision.design_plans(None, None, brief(), config("openai"))
            self.assertEqual(response["plans"], plans()["plans"])
            self.assertNotIn("蓝色海岸", str(record.call_args))
            self.assertEqual(record.call_args.args[3], "success")
            call.side_effect = HTTPException(504, "vision_timeout")
            with self.assertRaises(HTTPException):
                vision.design_plans(None, None, brief(), config("openai"))
            self.assertEqual(record.call_args.args[3], "failed")
