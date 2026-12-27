import json
import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock
import urllib.error
import urllib.request

import game
import sarvam
import server


class _FakeResponse:
    def __init__(self, payload):
        self._data = json.dumps(payload).encode("utf-8")

    def read(self):
        return self._data

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class GameTest(unittest.TestCase):
    def test_answers_are_hidden(self):
        self.assertNotIn("answer", game.public(0))
        self.assertNotIn("keywords", game.public(0))

    def test_needs_fix_and_reason(self):
        self.assertFalse(game.check(0, 1, "no idea")["solved"])
        self.assertTrue(game.check(0, 1, "the connection is never returned")["solved"])

    def test_no_hints_on_last_level(self):
        self.assertIsNone(game.hint(1, 0))

    def test_wrong_fix_skips_judge(self):
        called = False

        def boom(*args):
            nonlocal called
            called = True
            return {"explained": True, "feedback": ""}

        res = game.check(0, 0, "pool leak", judge=boom)
        self.assertFalse(called)
        self.assertFalse(res["solved"])
        self.assertEqual(res["judge"], "none")

    def test_llm_judge_verdict_and_fallback(self):
        reject = lambda s, f, r: {"explained": False, "feedback": "Mention empty carts."}
        res = game.check(0, 1, "pool issue", judge=reject)
        self.assertTrue(res["right"])
        self.assertFalse(res["solved"])
        self.assertEqual(res["judge"], "llm")
        self.assertEqual(res["feedback"], "Mention empty carts.")

        def failing_judge(*args):
            raise RuntimeError("API down")

        fallback = game.check(0, 1, "the connection is never returned", judge=failing_judge)
        self.assertTrue(fallback["solved"])
        self.assertEqual(fallback["judge"], "keyword")


class SarvamTest(unittest.TestCase):
    def test_load_env_parses_and_preserves_existing(self):
        with tempfile.TemporaryDirectory() as tmp:
            env_file = Path(tmp) / ".env"
            env_file.write_text(
                "# comment\nexport FOO='bar'\nSARVAM_API_KEY=\"from_file\"\n",
                encoding="utf-8",
            )
            with mock.patch.dict(os.environ, {"FOO": "existing"}, clear=True):
                sarvam.load_env(env_file)
                self.assertEqual(os.environ["FOO"], "existing")
                self.assertEqual(os.environ["SARVAM_API_KEY"], "from_file")

    def test_speak_uses_language_code_and_bulbul_v3(self):
        captured = {}

        def fake_urlopen(req, timeout=30):
            captured["url"] = req.full_url
            captured["body"] = json.loads(req.data.decode("utf-8"))
            return _FakeResponse({"audios": ["QUJD"]})

        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": "test-key"}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
                out = sarvam.speak("Server is down", "hi-IN")

        self.assertEqual(out, "QUJD")
        self.assertEqual(captured["url"], "https://api.sarvam.ai/text-to-speech")
        self.assertEqual(captured["body"]["language_code"], "hi-IN")
        self.assertNotIn("target_language_code", captured["body"])
        self.assertEqual(captured["body"]["model"], "bulbul:v3")
        self.assertEqual(captured["body"]["output_audio_codec"], "wav")

    def test_teammate_and_judge_use_v2_chat_completions(self):
        calls = []

        def fake_urlopen(req, timeout=30):
            calls.append((req.full_url, json.loads(req.data.decode("utf-8"))))
            if len(calls) == 1:
                return _FakeResponse({"choices": [{"message": {"content": "Fix checkout fast!"}}]})
            return _FakeResponse(
                {"choices": [{"message": {"content": '```json\n{"explained": true, "feedback": "Spot on."}\n```'}}]}
            )

        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": "test-key"}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
                line = sarvam.teammate("Checkout broken", "English")
                verdict = sarvam.judge(game.SCENARIOS[0], "try/finally", "returns early on empty cart")

        self.assertEqual(line, "Fix checkout fast!")
        self.assertEqual(calls[0][0], "https://api.sarvam.ai/v2/chat/completions")
        self.assertEqual(calls[0][1]["model"], "sarvam-105b-conversations")
        self.assertTrue(verdict["explained"])
        self.assertEqual(verdict["feedback"], "Spot on.")
        self.assertEqual(calls[1][1]["response_format"], {"type": "json_object"})

    def test_transcribe_uses_saaras_v4_and_mime_mapping(self):
        captured = {}

        def fake_urlopen(req, timeout=30):
            captured["url"] = req.full_url
            captured["body"] = req.data
            return _FakeResponse({"transcript": "empty cart skips pool.put"})

        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": "test-key"}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
                text = sarvam.transcribe(b"RIFFdata", mime_type="audio/webm;codecs=opus", language_code="en-IN")

        self.assertEqual(text, "empty cart skips pool.put")
        self.assertEqual(captured["url"], "https://api.sarvam.ai/speech-to-text")
        self.assertIn(b"saaras:v4", captured["body"])
        self.assertIn(b'filename="audio.webm"', captured["body"])
        self.assertIn(b"Content-Type: audio/webm", captured["body"])


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = server.create_server("127.0.0.1", 0)
        cls.port = cls.httpd.server_address[1]
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join(timeout=2)

    def _request(self, path, payload=None):
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        headers = {"Content-Type": "application/json"} if payload is not None else {}
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=data, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=5) as res:
                return res.status, res.read()
        except urllib.error.HTTPError as err:
            with err:
                return err.code, err.read()

    def test_health_and_root(self):
        status, html = self._request("/")
        self.assertEqual(status, 200)
        self.assertIn(b"BlackBox", html)

        status, body = self._request("/favicon.ico")
        self.assertEqual(status, 204)
        self.assertEqual(body, b"")

        with mock.patch.dict(os.environ, {}, clear=True):
            status, body = self._request("/health")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {"ok": True, "sarvam": False})

    def test_full_text_mode_flow_and_validation(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            status, body = self._request("/start", {"level": 0, "lang": "en-IN"})
            self.assertEqual(status, 200)
            data = json.loads(body)
            self.assertEqual(data["mode"], "text")
            self.assertNotIn("answer", data)

            status, body = self._request("/evidence", {"level": 0, "kind": "logs"})
            self.assertEqual(status, 200)
            self.assertIn("TimeoutError", json.loads(body)["text"])

            status, _ = self._request("/evidence", {"level": 0, "kind": "bad"})
            self.assertEqual(status, 400)

            status, body = self._request("/hint", {"level": 0, "used": 0, "lang": "en-IN"})
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(body)["hints_left"], 1)

            status, body = self._request("/fix", {"level": 0, "fix": 1, "reason": "connection never returned"})
            self.assertEqual(status, 200)
            self.assertTrue(json.loads(body)["solved"])

            status, body = self._request("/fix", {"level": 1, "fix": 0, "reason": "missing index on orders email"})
            self.assertEqual(status, 200)
            self.assertTrue(json.loads(body)["solved"])

            status, _ = self._request("/start", {"level": True, "lang": "en-IN"})
            self.assertEqual(status, 400)

            req = urllib.request.Request(f"http://127.0.0.1:{self.port}/transcribe", data=b"123")
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(req, timeout=5)
            ctx.exception.close()
            self.assertEqual(ctx.exception.code, 503)

    def test_sarvam_routes_with_mocked_client(self):
        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": "test-key"}):
            with mock.patch("sarvam.judge", return_value={"explained": True, "feedback": "Clear cause."}) as m_judge:
                status, body = self._request(
                    "/fix",
                    {"level": 1, "fix": 0, "reason": "orders.email has no index", "lang": "hi-IN"},
                )
            self.assertEqual(status, 200)
            parsed = json.loads(body)
            self.assertTrue(parsed["solved"])
            self.assertEqual(parsed["judge"], "llm")
            self.assertEqual(parsed["feedback"], "Clear cause.")
            m_judge.assert_called_once()

            with mock.patch("sarvam.transcribe", return_value="index missing on email") as m_stt:
                req = urllib.request.Request(
                    f"http://127.0.0.1:{self.port}/transcribe?lang=hi-IN",
                    data=b"webm-bytes",
                    headers={"Content-Type": "audio/webm;codecs=opus"},
                )
                with urllib.request.urlopen(req, timeout=5) as res:
                    self.assertEqual(res.status, 200)
                    self.assertEqual(json.loads(res.read())["text"], "index missing on email")
            m_stt.assert_called_once_with(
                b"webm-bytes",
                mime_type="audio/webm;codecs=opus",
                language_code="hi-IN",
                mode="codemix",
            )


if __name__ == "__main__":
    unittest.main()
