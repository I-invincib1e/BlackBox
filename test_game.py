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

_TEST_DB_DIR = None
_ORIG_BLACKBOX_DB = None
_ORIG_NO_PROXY = None


def setUpModule():
    global _TEST_DB_DIR, _ORIG_BLACKBOX_DB, _ORIG_NO_PROXY
    _ORIG_BLACKBOX_DB = os.environ.get("BLACKBOX_DB")
    _ORIG_NO_PROXY = os.environ.get("NO_PROXY")
    _TEST_DB_DIR = tempfile.TemporaryDirectory()
    os.environ["BLACKBOX_DB"] = str(Path(_TEST_DB_DIR.name) / "test_blackbox.db")
    os.environ["NO_PROXY"] = "127.0.0.1,localhost"


def tearDownModule():
    global _TEST_DB_DIR
    if _ORIG_BLACKBOX_DB is None:
        os.environ.pop("BLACKBOX_DB", None)
    else:
        os.environ["BLACKBOX_DB"] = _ORIG_BLACKBOX_DB
    if _ORIG_NO_PROXY is None:
        os.environ.pop("NO_PROXY", None)
    else:
        os.environ["NO_PROXY"] = _ORIG_NO_PROXY
    if _TEST_DB_DIR is not None:
        _TEST_DB_DIR.cleanup()
        _TEST_DB_DIR = None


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
        pub = game.public(0)
        self.assertNotIn("answer", pub)
        self.assertNotIn("keywords", pub)
        self.assertIn("severity", pub)
        self.assertIn("service", pub)

    def test_needs_fix_and_reason(self):
        self.assertFalse(game.check(0, 1, "no idea")["solved"])
        self.assertTrue(game.check(0, 1, "the connection is never returned")["solved"])

    def test_no_hints_on_last_level(self):
        last = len(game.SCENARIOS) - 1
        self.assertIsNone(game.hint(last, 0))

    def test_all_scenarios_valid_and_solvable(self):
        self.assertEqual(len(game.SCENARIOS), 5)
        for idx, s in enumerate(game.SCENARIOS):
            pub = game.public(idx)
            self.assertNotIn("answer", pub)
            self.assertNotIn("keywords", pub)
            self.assertEqual(set(s["evidence"].keys()), set(game.EVIDENCE_KINDS))
            self.assertTrue(0 <= s["answer"] < len(s["fixes"]))
            self.assertTrue(s["keywords"])
            res = game.check(idx, s["answer"], " ".join(s["keywords"]))
            self.assertTrue(res["solved"], f"Scenario {s['id']} should solve with keywords")
            terms = game.stt_keyterms(idx)
            self.assertTrue(1 <= len(terms) <= 50)
            self.assertTrue(all(len(t) <= 64 for t in terms))
            self.assertTrue(any(t in terms for t in s["keyterms"]))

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

    def test_weak_and_dismissive_explanations_rejected(self):
        for weak in ("The pool is fine.", "pool", "Database looks healthy", "No leak here"):
            res = game.check(0, 1, weak)
            self.assertTrue(res["right"])
            self.assertFalse(res["explained"], f"Expected rejection for: {weak!r}")
            self.assertFalse(res["solved"], f"Expected unsolved for: {weak!r}")
        ok_res = game.check(0, 1, "zero cart checkout leaks connection back to pool")
        self.assertTrue(ok_res["solved"])

    def test_custom_scenario_persists_across_memory_reset(self):
        sid, _ = game.register_scenario({
            "severity": "SEV-1",
            "service": "worker",
            "title": "Queue stuck",
            "call": "Queue backlog growing.",
            "evidence": {"logs": "WARN lag", "metrics": "lag=500", "code": "while True: pass"},
            "fixes": ["Ack cleanly", "Restart", "Drop queue", "Scale"],
            "answer": 0,
            "hints": ["Check ack."],
            "keywords": ["ack", "queue"],
        })
        game.CUSTOM_SCENARIOS.clear()
        reloaded = game.get_scenario(sid)
        self.assertEqual(reloaded["service"], "worker")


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

    def test_speak_uses_language_code_speaker_and_bulbul_v4_flash(self):
        captured = []

        def fake_urlopen(req, timeout=30):
            captured.append((req.full_url, json.loads(req.data.decode("utf-8"))))
            return _FakeResponse({"audios": ["QUJD"]})

        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": "test-key"}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
                out1 = sarvam.speak("Server is down", "hi-IN", speaker="priya")
                out2 = sarvam.speak("Server is down", "ta-IN", speaker="unknown_voice")

        self.assertEqual(out1, "QUJD")
        self.assertEqual(out2, "QUJD")
        self.assertEqual(captured[0][0], "https://api.sarvam.ai/text-to-speech")
        self.assertEqual(captured[0][1]["language_code"], "hi-IN")
        self.assertEqual(captured[0][1]["speaker"], "priya_hi_recovery")
        self.assertEqual(captured[0][1]["pace"], 1.06)
        self.assertEqual(captured[1][1]["speaker"], "ishita_enhi_companion")
        self.assertNotIn("target_language_code", captured[0][1])
        self.assertEqual(captured[0][1]["model"], "bulbul:v4-flash")
        self.assertEqual(captured[0][1]["output_audio_codec"], "wav")

    def test_identify_language_and_translate(self):
        captured = []

        def fake_urlopen(req, timeout=30):
            captured.append((req.full_url, json.loads(req.data.decode("utf-8"))))
            if req.full_url.endswith("/text-lid"):
                return _FakeResponse({"language_code": "hi-IN", "script_code": "Latn"})
            return _FakeResponse({"translated_text": "Checkout में error आ रहा है।"})

        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": "test-key"}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
                lid = sarvam.identify_language("checkout me error aa raha hai")
                tr = sarvam.translate("Checkout is throwing errors", "hi-IN")

        self.assertEqual(lid, {"language_code": "hi-IN", "script_code": "Latn"})
        self.assertEqual(tr, "Checkout में error आ रहा है।")
        self.assertEqual(captured[0][0], "https://api.sarvam.ai/text-lid")
        self.assertEqual(captured[1][0], "https://api.sarvam.ai/translate")
        self.assertEqual(captured[1][1]["model"], "mayura:v1")
        self.assertEqual(captured[1][1]["mode"], "code-mixed")

    def test_generate_diagnostic_and_interview_payloads(self):
        calls = []

        def fake_urlopen(req, timeout=30):
            calls.append(json.loads(req.data.decode("utf-8")))
            idx = len(calls)
            if idx == 1:
                return _FakeResponse({"choices": [{"message": {"content": json.dumps({
                    "severity": "SEV-1",
                    "service": "kafka-worker",
                    "title": "Consumer lag spiking",
                    "call": "Kafka lag is growing fast!",
                    "evidence": {"logs": "WARN lag=5000", "metrics": "Lag 5000 | CPU 40%", "code": "for m in c:\n    process(m)"},
                    "fixes": ["Commit offsets safely", "Restart", "Add CPU", "Drop topic"],
                    "answer": 0,
                    "hints": ["Look at commit timing."],
                    "keywords": ["offset", "commit"],
                    "keyterms": ["Kafka", "offset"],
                })}}]})
            if idx == 2:
                return _FakeResponse({"choices": [{"message": {"content": "TOPIC PARTITION CURRENT-OFFSET LAG\nevents 0 1200 5000"}}]})
            if idx == 3:
                return _FakeResponse({"choices": [{"message": {"content": "How do you prevent duplicate processing on rebalance?"}}]})
            return _FakeResponse({"choices": [{"message": {"content": json.dumps({
                "passed": True, "diagnosis": 5, "production_safety": 4, "communication": 5, "feedback": "Solid idempotency plan."
            })}}]})

        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": "test-key"}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
                gen = sarvam.generate_scenario("Kafka lag", "Staff")
                sid, scen = game.register_scenario(gen)
                cli = sarvam.run_diagnostic(scen, "kafka-consumer-groups --describe")
                probe = sarvam.interview_probe(scen, scen["fixes"][0], "slow batch blocks commit")
                grade = sarvam.interview_grade(scen, scen["fixes"][0], "Use idempotent consumer keys and canary deploy")

        self.assertTrue(sid.startswith("gen_"))
        self.assertEqual(calls[0]["response_format"]["type"], "json_schema")
        self.assertIn("LAG", cli)
        self.assertIn("rebalance", probe)
        self.assertTrue(grade["passed"])
        self.assertEqual(grade["bonus"], 250)
        self.assertEqual(grade["rubric"]["production_safety"], 4)

    def test_teammate_reply_judge_and_debrief_use_v2_chat_completions(self):
        calls = []

        def fake_urlopen(req, timeout=30):
            calls.append((req.full_url, json.loads(req.data.decode("utf-8"))))
            idx = len(calls)
            if idx == 1:
                return _FakeResponse({"choices": [{"message": {"content": "Fix checkout fast!"}}]})
            if idx == 2:
                return _FakeResponse({"choices": [{"message": {"content": "Deploy v42 finished at 11:58."}}]})
            if idx == 3:
                return _FakeResponse(
                    {"choices": [{"message": {"content": '```json\n{"explained": true, "feedback": "Spot on."}\n```'}}]}
                )
            return _FakeResponse({"choices": [{"message": {"content": "Strong shift with clean root causes."}}]})

        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": "test-key"}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
                line = sarvam.teammate("Checkout broken", "English")
                ans = sarvam.reply(
                    game.SCENARIOS[0],
                    "When did deploy finish?",
                    "English",
                    history=[{"role": "assistant", "content": "Checkout failing!"}],
                )
                verdict = sarvam.judge(game.SCENARIOS[0], "try/finally", "returns early on empty cart")
                postmortem = sarvam.debrief({"solved": 5, "total": 5, "elapsed_s": 90, "hints": 0, "wrong": 0, "score": 5000})

        self.assertEqual(line, "Fix checkout fast!")
        self.assertEqual(ans, "Deploy v42 finished at 11:58.")
        self.assertTrue(verdict["explained"])
        self.assertEqual(verdict["feedback"], "Spot on.")
        self.assertEqual(postmortem, "Strong shift with clean root causes.")
        for url, payload in calls:
            self.assertEqual(url, "https://api.sarvam.ai/v2/chat/completions")
            self.assertEqual(payload["model"], "sarvam-105b-conversations")
        self.assertEqual(calls[1][1]["messages"][1]["content"], "Checkout failing!")
        self.assertIn("<player_question>", calls[1][1]["messages"][-1]["content"])
        self.assertEqual(calls[2][1]["response_format"], {"type": "json_object"})

    def test_transcribe_uses_saaras_v4_and_mime_mapping(self):
        captured = {}

        def fake_urlopen(req, timeout=30):
            captured["url"] = req.full_url
            captured["body"] = req.data
            return _FakeResponse({"transcript": "empty cart skips pool.put"})

        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": "test-key"}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
                text = sarvam.transcribe(
                    b"RIFFdata",
                    mime_type="audio/webm;codecs=opus",
                    language_code="en-IN",
                    keyterms=["pool.put", "TimeoutError"],
                )

        self.assertEqual(text, "empty cart skips pool.put")
        self.assertEqual(captured["url"], "https://api.sarvam.ai/speech-to-text")
        self.assertIn(b"saaras:v4", captured["body"])
        self.assertIn(b'name="keyterms"', captured["body"])
        self.assertIn(b'["pool.put", "TimeoutError"]', captured["body"])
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

    def _request(self, path, payload=None, method=None):
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        headers = {"Content-Type": "application/json"} if payload is not None else {}
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=data, headers=headers, method=method)
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            with opener.open(req, timeout=5) as res:
                return res.status, res.read()
        except urllib.error.HTTPError as err:
            with err:
                return err.code, err.read()

    def test_health_and_root(self):
        status, html = self._request("/")
        self.assertEqual(status, 200)
        self.assertIn(b"BlackBox", html)
        self.assertIn(b"/static/styles.css", html)
        self.assertIn(b"/static/app.js", html)

        status, css = self._request("/static/styles.css")
        self.assertEqual(status, 200)
        self.assertIn(b"--bg: #09090b", css)

        status, js = self._request("/static/app.js")
        self.assertEqual(status, 200)
        self.assertIn(b"enterIncidentUI", js)

        status, _ = self._request("/static/../server.py")
        self.assertEqual(status, 404)

        status, body = self._request("/favicon.ico")
        self.assertEqual(status, 204)
        self.assertEqual(body, b"")

        with mock.patch.dict(os.environ, {"BLACKBOX_DB": os.environ["BLACKBOX_DB"], "NO_PROXY": "127.0.0.1,localhost"}, clear=True):
            status, body = self._request("/health")
        self.assertEqual(status, 200)
        parsed = json.loads(body)
        self.assertTrue(parsed["ok"])
        self.assertFalse(parsed["sarvam"])
        self.assertEqual(len(parsed["languages"]), 11)
        self.assertTrue(any(s["id"] == "priya_hi_recovery" for s in parsed["speakers"]))

    def test_full_text_mode_flow_and_validation(self):
        with mock.patch.dict(os.environ, {"BLACKBOX_DB": os.environ["BLACKBOX_DB"], "NO_PROXY": "127.0.0.1,localhost"}, clear=True):
            status, body = self._request("/start", {"level": 0, "lang": "ta-IN", "speaker": "kavya"})
            self.assertEqual(status, 200)
            data = json.loads(body)
            self.assertEqual(data["mode"], "text")
            self.assertEqual(data["total"], 5)
            self.assertNotIn("answer", data)

            status, body = self._request("/evidence", {"level": 0, "kind": "logs"})
            self.assertEqual(status, 200)
            self.assertIn("TimeoutError", json.loads(body)["text"])

            status, _ = self._request("/evidence", {"level": 0, "kind": "bad"})
            self.assertEqual(status, 400)

            status, body = self._request("/ask", {"level": 0, "question": "When was the last deploy?"})
            self.assertEqual(status, 200)
            self.assertIn("deploy v42", json.loads(body)["text"])

            status, _ = self._request("/ask", {"level": 0, "question": "   "})
            self.assertEqual(status, 400)

            status, body = self._request("/hint", {"level": 0, "used": 0, "lang": "en-IN"})
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(body)["hints_left"], 1)

            status, body = self._request("/fix", {"level": 0, "fix": 3, "reason": "raising pool"})
            self.assertEqual(status, 200)
            bad_res = json.loads(body)
            self.assertFalse(bad_res["solved"])
            self.assertIn("100/100", bad_res["consequence"]["metrics"])
            self.assertIn("PostgresFATAL", bad_res["consequence"]["log"])
            self.assertEqual(bad_res["consequence"]["health_delta"], -15)

            status, body = self._request("/fix", {"level": 0, "fix": 1, "reason": "connection never returned"})
            self.assertEqual(status, 200)
            self.assertTrue(json.loads(body)["solved"])

            status, body = self._request("/exec", {"level": 0, "command": "git log -n 3"})
            self.assertEqual(status, 200)
            self.assertIn("checkout-api", json.loads(body)["output"])

            status, body = self._request("/interview", {"phase": "probe", "level": 0, "fix": 1, "reason": "pool leak"})
            self.assertEqual(status, 200)
            self.assertIn("roll back", json.loads(body)["text"])

            status, body = self._request("/interview", {"phase": "grade", "level": 0, "fix": 1, "defense": "Deploy canary and monitor latency alerts for rollback"})
            self.assertEqual(status, 200)
            self.assertTrue(json.loads(body)["passed"])

            status, _ = self._request("/generate", {"topic": "Redis stampede"})
            self.assertEqual(status, 503)

            status, body = self._request("/debrief", {"stats": {"solved": 5, "total": 5, "elapsed_s": 42, "hints": 1, "wrong": 0}})
            self.assertEqual(status, 200)
            self.assertIn("5/5", json.loads(body)["text"])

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

            with mock.patch("sarvam.reply", return_value="Yes, deploy v42 went out at 11:58.") as m_reply:
                with mock.patch("sarvam.speak", return_value="QUJD") as m_speak:
                    status, body = self._request(
                        "/ask",
                        {"level": 0, "question": "Any recent deploy?", "lang": "ta-IN", "speaker": "kavya"},
                    )
            self.assertEqual(status, 200)
            ask_data = json.loads(body)
            self.assertEqual(ask_data["mode"], "voice")
            self.assertEqual(ask_data["audio"], "QUJD")
            m_reply.assert_called_once()
            m_speak.assert_called_once_with("Yes, deploy v42 went out at 11:58.", "ta-IN", speaker="kavya_hi_conversational")

            with mock.patch("sarvam.identify_language", return_value={"language_code": "hi-IN", "script_code": "Latn"}):
                with mock.patch("sarvam.reply", return_value="11:58 par deploy hua tha.") as m_auto_reply:
                    with mock.patch("sarvam.speak", return_value="QVVESQ=="):
                        status, body = self._request(
                            "/ask",
                            {"level": 0, "question": "deploy kab hua tha?", "lang": "en-IN", "auto_lang": True},
                        )
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(body)["lang"], "hi-IN")
            self.assertEqual(m_auto_reply.call_args[0][2], "Hindi")

            with mock.patch("sarvam.translate", return_value="Logs में timeout दिख रहा है") as m_tr:
                status, body = self._request("/translate", {"text": "Timeout in logs", "target": "hi-IN"})
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(body)["text"], "Logs में timeout दिख रहा है")
            m_tr.assert_called_once_with("Timeout in logs", "hi-IN", source_language_code="auto", mode="code-mixed")

            fake_gen = {
                "severity": "SEV-1",
                "service": "kube-api",
                "title": "CrashLoopBackOff on worker",
                "call": "Pods keep restarting!",
                "evidence": {"logs": "OOMKilled", "metrics": "Mem 100%", "code": "limit: 64Mi"},
                "fixes": ["Increase memory limit", "Restart node", "Delete pod", "Ignore"],
                "answer": 0,
                "hints": ["Check memory limit."],
                "keywords": ["memory", "limit"],
                "keyterms": ["OOMKilled", "CrashLoopBackOff"],
            }
            with mock.patch("sarvam.generate_scenario", return_value=fake_gen):
                with mock.patch("sarvam.teammate", return_value="Pods are crashing right now!"):
                    with mock.patch("sarvam.speak", return_value="QUJD"):
                        status, body = self._request(
                            "/generate",
                            {"topic": "Kubernetes CrashLoopBackOff", "seniority": "Staff", "session_id": "s_gen"},
                        )
            self.assertEqual(status, 200)
            gen_data = json.loads(body)
            self.assertTrue(gen_data["custom"])
            self.assertNotIn("answer", gen_data)
            sid = gen_data["level"]

            with mock.patch("sarvam.fix_consequence", return_value={"log": "ERROR still crashing", "metrics": "Restarts: 19", "reaction": "Restarting node didn't stop the OOM!", "health_delta": -15, "error_delta": 14}) as m_cons:
                status, body = self._request("/fix", {"level": sid, "fix": 1, "reason": "restart", "session_id": "s_gen"})
            self.assertEqual(status, 200)
            cons_res = json.loads(body)
            self.assertFalse(cons_res["right"])
            self.assertEqual(cons_res["consequence"]["metrics"], "Restarts: 19")
            m_cons.assert_called_once()

            with mock.patch("sarvam.run_diagnostic", return_value="NAME READY STATUS RESTARTS\nworker 0/1 CrashLoopBackOff 19") as m_exec:
                status, body = self._request(
                    "/exec",
                    {"level": sid, "command": "kubectl get pods", "session_id": "s_gen"},
                )
            self.assertEqual(status, 200)
            self.assertIn("CrashLoopBackOff", json.loads(body)["output"])
            self.assertIn("ERROR still crashing", m_exec.call_args.kwargs["extra_logs"])
            self.assertEqual(m_exec.call_args.kwargs["current_metrics"], "Restarts: 19")

            with mock.patch("sarvam.interview_probe", return_value="How do you set requests vs limits safely?"):
                with mock.patch("sarvam.speak", return_value="QVVESQ=="):
                    status, body = self._request("/interview", {"phase": "probe", "level": sid, "fix": 0, "reason": "OOM"})
            self.assertEqual(status, 200)
            self.assertIn("limits", json.loads(body)["text"])

            with mock.patch("sarvam.interview_grade", return_value={"passed": True, "bonus": 250, "rubric": {"diagnosis": 5, "production_safety": 5, "communication": 4}, "feedback": "Great rollout plan."}):
                status, body = self._request("/interview", {"phase": "grade", "level": sid, "fix": 0, "defense": "Set requests=limits and canary rollout"})
            self.assertEqual(status, 200)
            self.assertTrue(json.loads(body)["passed"])

            with mock.patch("sarvam.debrief", return_value="Clean 5/5 shift!") as m_deb:
                with mock.patch("sarvam.speak", return_value="QVVESQ=="):
                    status, body = self._request(
                        "/debrief",
                        {"lang": "en-IN", "speaker": "rahul", "stats": {"solved": 5, "total": 5, "elapsed_s": 80, "hints": 0, "wrong": 0, "score": 5000}},
                    )
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(body)["text"], "Clean 5/5 shift!")
            m_deb.assert_called_once()

            with mock.patch("sarvam.transcribe", return_value="index missing on email") as m_stt:
                req = urllib.request.Request(
                    f"http://127.0.0.1:{self.port}/transcribe?lang=hi-IN&level=1",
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
                keyterms=game.stt_keyterms(1),
            )

            with mock.patch("sarvam.transcribe", return_value="missing index") as m_stt_en:
                req = urllib.request.Request(
                    f"http://127.0.0.1:{self.port}/transcribe?lang=en-IN",
                    data=b"webm-bytes",
                    headers={"Content-Type": "audio/webm"},
                )
                with urllib.request.urlopen(req, timeout=5) as res:
                    self.assertEqual(res.status, 200)
            m_stt_en.assert_called_once_with(
                b"webm-bytes",
                mime_type="audio/webm",
                language_code="en-IN",
                mode="transcribe",
                keyterms=game.stt_keyterms(None),
            )

            with mock.patch("sarvam.transcribe", return_value="empty cart") as m_stt_auto:
                with mock.patch("sarvam.identify_language", return_value={"language_code": "hi-IN", "script_code": "Latn"}):
                    req = urllib.request.Request(
                        f"http://127.0.0.1:{self.port}/transcribe?lang=unknown&level=0",
                        data=b"webm-bytes",
                        headers={"Content-Type": "audio/webm"},
                    )
                    with urllib.request.urlopen(req, timeout=5) as res:
                        self.assertEqual(res.status, 200)
                        stt_auto_json = json.loads(res.read())
                        self.assertEqual(stt_auto_json["detected_lang"], "hi-IN")
                        self.assertEqual(stt_auto_json["detected_name"], "Hindi")
            m_stt_auto.assert_called_once_with(
                b"webm-bytes",
                mime_type="audio/webm",
                language_code="unknown",
                mode="codemix",
                keyterms=game.stt_keyterms(0),
            )

    def test_authoritative_state_unified_in_offline_mode(self):
        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": ""}, clear=False):
            status, _ = self._request("/start", {"level": 0, "lang": "en-IN", "session_id": "sess_sync"})
            self.assertEqual(status, 200)

            status, wrong_body = self._request("/fix", {"level": 0, "fix": 3, "reason": "increase pool to 100", "session_id": "sess_sync"})
            self.assertEqual(status, 200)
            wrong_json = json.loads(wrong_body)
            self.assertFalse(wrong_json["right"])
            self.assertIn("100/100", wrong_json["state"]["metrics"])

            status, top_body = self._request("/exec", {"level": 0, "command": "top", "session_id": "sess_sync"})
            self.assertEqual(status, 200)
            top_out = json.loads(top_body)["output"]
            self.assertIn("100/100", top_out)
            self.assertNotIn("10/10", top_out)
            self.assertIn("HEALTH=33%", top_out)

            status, ev_body = self._request("/evidence", {"level": 0, "kind": "metrics", "session_id": "sess_sync"})
            self.assertEqual(status, 200)
            self.assertIn("100/100", json.loads(ev_body)["text"])

            status, ask_body = self._request("/ask", {"level": 0, "question": "What are metrics doing?", "session_id": "sess_sync"})
            self.assertEqual(status, 200)
            self.assertIn("100/100", json.loads(ask_body)["text"])

            status, tick_body = self._request("/tick", {"level": 0, "sla_ticks": 2, "session_id": "sess_sync"})
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(tick_body)["state"]["health"], 27)

            status, weak_body = self._request("/fix", {"level": 0, "fix": 1, "reason": "The pool is fine.", "session_id": "sess_sync"})
            self.assertEqual(status, 200)
            weak_json = json.loads(weak_body)
            self.assertTrue(weak_json["right"])
            self.assertFalse(weak_json["explained"])
            self.assertFalse(weak_json["solved"])

    def test_history_endpoints_and_static_modules(self):
        for rel in ("/static/app.js", "/static/js/api.js", "/static/js/voice.js", "/static/js/history.js", "/static/js/terminal.js"):
            status, _ = self._request(rel)
            self.assertEqual(status, 200)

        status, post_body = self._request("/history", {
            "client_id": "usr_test1",
            "ts": "2026-12-28T01:00:00Z",
            "title": "5-Incident Shift",
            "category": "shift",
            "grade": "S",
            "score": 4800,
            "hints": 0,
            "wrong": 0,
            "elapsed_s": 95,
            "solved": 5,
            "breakdown": [{"id": "pool", "label": "Connection Leaks", "solved": True, "clean": True, "score": 1000}],
        })
        self.assertEqual(status, 200)
        saved = json.loads(post_body)
        self.assertEqual(len(saved["runs"]), 1)
        self.assertEqual(saved["mastery"]["pool"]["clean"], 1)

        status, loaded_body = self._request("/history?client_id=usr_test1")
        self.assertEqual(status, 200)
        loaded = json.loads(loaded_body)
        self.assertEqual(loaded["runs"][0]["score"], 4800)

        status, cleared_body = self._request("/history?client_id=usr_test1", method="DELETE")
        self.assertEqual(status, 200)
        cleared = json.loads(cleared_body)
        self.assertEqual(cleared["runs"], [])
        self.assertEqual(cleared["mastery"], {})


if __name__ == "__main__":
    unittest.main()
