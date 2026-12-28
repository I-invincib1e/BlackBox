"""Run: python server.py  then open http://localhost:8000"""
from email.parser import BytesParser
from email.policy import default as EMAIL_POLICY
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import signal
from urllib.parse import parse_qs, urlsplit
import game
import sarvam

STATIC_DIR = (Path(__file__).parent / "static").resolve()
PAGE = STATIC_DIR / "index.html"
STATIC_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".gif": "image/gif",
}
LANGS = {
    "en-IN": "English",
    "hi-IN": "Hindi",
    "bn-IN": "Bengali",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
    "kn-IN": "Kannada",
    "ml-IN": "Malayalam",
    "mr-IN": "Marathi",
    "gu-IN": "Gujarati",
    "pa-IN": "Punjabi",
    "od-IN": "Odia",
}
TRANSLATE_MODES = ("code-mixed", "modern-colloquial", "classic-colloquial", "formal")
SENIORITIES = ("Junior", "Senior", "Staff")
SARVAM_ROUTES = frozenset(
    {
        "/transcribe",
        "/postmortem-drill",
        "/start",
        "/generate",
        "/exec",
        "/hint",
        "/ask",
        "/checkin",
        "/translate",
        "/fix",
        "/interview",
        "/debrief",
    }
)
GEN_ROUTES = frozenset({"/generate", "/postmortem-drill"})
MAX_JSON_BYTES = 32_768
MAX_AUDIO_BYTES = 3_000_000
MAX_PDF_BYTES = 4_000_000
MAX_TEXT_CHARS = 2_000


def _int_field(data, key):
    val = data.get(key)
    if not isinstance(val, int) or isinstance(val, bool):
        raise ValueError(f"Invalid integer field: {key}")
    return val


def _level_field(data):
    ref = data.get("level")
    game.get_scenario(ref)
    return ref


def _session_field(data):
    sid = data.get("session_id")
    return game.DEFAULT_SESSION_ID if sid is None else (str(sid).strip()[:64] or game.DEFAULT_SESSION_ID)


def _client_field(data=None, qs=None):
    cid = data.get("client_id") if isinstance(data, dict) else None
    if not cid and qs:
        cid = qs.get("client_id", [None])[0]
    return str(cid or "default").strip()[:64] or "default"


def _lang_field(data, key="lang", required=True):
    lang = data.get(key)
    if lang is None and not required:
        return "en-IN"
    if lang not in LANGS:
        raise ValueError(f"Unsupported language: {lang!r}")
    return lang


def _speaker_field(data):
    speaker = data.get("speaker")
    if speaker is None:
        return "ishita_enhi_companion"
    if speaker not in sarvam.SPEAKERS:
        raise ValueError(f"Unsupported speaker: {speaker!r}")
    return sarvam.resolve_speaker(speaker)


def voice(line, code, speaker="ishita_enhi_companion", rephrase=True):
    """Optionally rephrase and synthesize speech via Sarvam, falling back cleanly to text."""
    if not sarvam.has_key():
        return {"text": line, "audio": None, "mode": "text"}
    said = line
    if rephrase:
        try:
            said = sarvam.teammate(line, LANGS[code])
        except Exception as err:
            print("Sarvam chat error:", err)
    audio = None
    try:
        audio = sarvam.speak(said, code, speaker=speaker)
    except Exception as err:
        print("Sarvam TTS error:", err)
    return {"text": said, "audio": audio, "mode": "voice" if audio else "text"}


class BlackBoxServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def send(self, data, kind="application/json", status=200, extra_headers=None):
        body = data if isinstance(data, bytes) else json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlsplit(self.path)
        path = parsed.path
        if path == "/":
            self.send(PAGE.read_bytes(), "text/html; charset=utf-8")
        elif path == "/health":
            self.send(
                {
                    "ok": True,
                    "sarvam": sarvam.has_key(),
                    "languages": [{"code": k, "name": v} for k, v in LANGS.items()],
                    "speakers": list(sarvam.SPEAKER_OPTIONS),
                    "seniorities": list(SENIORITIES),
                }
            )
        elif path == "/history":
            qs = parse_qs(parsed.query)
            self.send(game.get_history(_client_field(qs=qs)))
        elif path == "/favicon.ico":
            self.send(b"", "image/x-icon", status=204)
        elif path.startswith("/static/"):
            rel = path[len("/static/"):]
            target = (STATIC_DIR / rel).resolve()
            if not rel or not target.is_file() or not target.is_relative_to(STATIC_DIR):
                return self.send({"error": "not found"}, status=404)
            kind = STATIC_TYPES.get(target.suffix.lower(), "application/octet-stream")
            self.send(target.read_bytes(), kind)
        else:
            self.send({"error": "not found"}, status=404)

    def do_DELETE(self):
        parsed = urlsplit(self.path)
        if parsed.path == "/history":
            qs = parse_qs(parsed.query)
            return self.send(game.clear_history(_client_field(qs=qs)))
        self.send({"error": "not found"}, status=404)

    def do_POST(self):
        parsed = urlsplit(self.path)
        path = parsed.path
        if path in SARVAM_ROUTES:
            client_ip = game.extract_client_ip(self.headers, self.client_address[0])
            scope = "gen" if path in GEN_ROUTES else "default"
            allowed, msg, retry_after = game.check_rate_limit(client_ip, scope=scope)
            if not allowed:
                return self.send(
                    {"error": msg, "retry_after": retry_after},
                    status=429,
                    extra_headers={"Retry-After": str(retry_after)},
                )
        try:
            size = int(self.headers.get("Content-Length", 0))
        except ValueError:
            return self.send({"error": "invalid content-length"}, status=400)
        if path == "/postmortem-drill":
            limit = MAX_PDF_BYTES
        elif path == "/transcribe":
            limit = MAX_AUDIO_BYTES
        else:
            limit = MAX_JSON_BYTES
        if size < 0 or size > limit:
            cap_label = f"{limit // 1_000_000} MB" if limit >= 1_000_000 else f"{limit // 1024} KB"
            return self.send({"error": f"Payload too large (max {cap_label})."}, status=413)
        raw = self.rfile.read(size)

        if path == "/postmortem-drill":
            if not sarvam.has_key():
                return self.send({"error": "Postmortem PDF drill generation requires SARVAM_API_KEY."}, status=503)
            if not raw:
                return self.send({"error": "No PDF uploaded."}, status=400)
            ctype = self.headers.get("Content-Type", "application/pdf")
            pdf_bytes = raw
            if ctype.lower().startswith("multipart/form-data"):
                pdf_bytes = b""
                parsed_msg = BytesParser(policy=EMAIL_POLICY).parsebytes(
                    f"Content-Type: {ctype}\r\nMIME-Version: 1.0\r\n\r\n".encode("latin-1", errors="ignore") + raw
                )
                for part in parsed_msg.iter_parts():
                    if part.get_param("name", header="Content-Disposition") == "file" or part.get_filename():
                        pdf_bytes = part.get_payload(decode=True) or b""
                        break
            if not pdf_bytes or not pdf_bytes.startswith(b"%PDF-"):
                return self.send({"error": "Upload must be a valid PDF file."}, status=400)
            if len(pdf_bytes) > MAX_PDF_BYTES:
                return self.send({"error": "PDF too large (max 4 MB)."}, status=413)

            qs = parse_qs(parsed.query)
            lang = qs.get("lang", ["en-IN"])[0]
            if lang not in LANGS:
                lang = "en-IN"
            speaker = sarvam.resolve_speaker(qs.get("speaker", ["ishita_enhi_companion"])[0])
            seniority = qs.get("seniority", ["Senior"])[0]
            if seniority not in SENIORITIES:
                seniority = "Senior"
            session_id = _session_field({"session_id": qs.get("session_id", [None])[0]})
            try:
                doc_text = sarvam.extract_document_text(pdf_bytes, language=lang)
                raw_scen = sarvam.generate_scenario_from_postmortem(doc_text, seniority=seniority)
                sid, scen = game.register_scenario(raw_scen)
            except ValueError as err:
                return self.send({"error": str(err)}, status=400)
            except Exception as err:
                print("Sarvam postmortem PDF error:", sarvam.sanitize_error(err))
                return self.send({"error": "Could not extract or build a drill from that PDF."}, status=502)
            state = game.init_session(sid, session_id=session_id)
            s = game.public(sid, session_id=session_id)
            return self.send(
                s
                | voice(scen["call"], lang, speaker=speaker)
                | {"sarvam": True, "state": state}
            )

        if path == "/transcribe":
            if not sarvam.has_key():
                return self.send({"error": "Voice transcription requires SARVAM_API_KEY."}, status=503)
            if not raw:
                return self.send({"error": "No audio recorded."}, status=400)
            qs = parse_qs(parsed.query)
            lang = qs.get("lang", ["unknown"])[0]
            if lang not in LANGS:
                lang = "unknown"
            level_raw = qs.get("level", [None])[0]
            if level_raw is None:
                level = None
            elif level_raw.isdigit():
                level = int(level_raw)
            else:
                level = level_raw
            mode = "transcribe" if lang == "en-IN" else "codemix"
            mime = self.headers.get("Content-Type", "audio/webm")
            try:
                transcript = sarvam.transcribe(
                    raw,
                    mime_type=mime,
                    language_code=lang,
                    mode=mode,
                    keyterms=game.stt_keyterms(level),
                )
                result = {"text": transcript}
                if lang == "unknown" and transcript:
                    try:
                        lid = sarvam.identify_language(transcript)
                        detected = lid.get("language_code")
                        if detected in LANGS:
                            result["detected_lang"] = detected
                            result["detected_name"] = LANGS[detected]
                        if lid.get("script_code"):
                            result["script_code"] = lid["script_code"]
                    except Exception as lid_err:
                        print("Sarvam LID warning:", sarvam.sanitize_error(lid_err))
                return self.send(result)
            except Exception as err:
                print("Sarvam STT error:", sarvam.sanitize_error(err))
                return self.send({"error": "Transcription failed."}, status=502)

        try:
            d = json.loads(raw)
            if not isinstance(d, dict):
                raise ValueError("Expected JSON object")
            if path == "/start":
                level = _level_field(d)
                lang = _lang_field(d)
                speaker = _speaker_field(d)
                session_id = _session_field(d)
                state = game.init_session(level, session_id=session_id)
                s = game.public(level, session_id=session_id)
                return self.send(
                    s
                    | voice(s["call"], lang, speaker=speaker)
                    | {"sarvam": sarvam.has_key(), "state": state}
                )
            if path == "/generate":
                if not sarvam.has_key():
                    return self.send({"error": "Custom incident generation requires SARVAM_API_KEY."}, status=503)
                topic = d.get("topic", "")
                if not isinstance(topic, str) or len(topic.strip()) < 2:
                    raise ValueError("Topic must be at least 2 characters")
                seniority = d.get("seniority", "Senior")
                if seniority not in SENIORITIES:
                    seniority = "Senior"
                lang = _lang_field(d, required=False)
                speaker = _speaker_field(d)
                session_id = _session_field(d)
                try:
                    raw_scen = sarvam.generate_scenario(topic.strip()[:120], seniority=seniority)
                    sid, scen = game.register_scenario(raw_scen)
                except Exception as err:
                    print("Sarvam generate error:", sarvam.sanitize_error(err))
                    return self.send({"error": "Could not generate scenario for that topic. Try again."}, status=502)
                state = game.init_session(sid, session_id=session_id)
                s = game.public(sid, session_id=session_id)
                return self.send(
                    s
                    | voice(scen["call"], lang, speaker=speaker)
                    | {"sarvam": True, "state": state}
                )
            if path == "/evidence":
                level = _level_field(d)
                kind = d.get("kind")
                session_id = _session_field(d)
                state = game.get_session_state(level, session_id=session_id)
                return self.send({"text": game.evidence(level, kind, session_id=session_id), "state": state})
            if path == "/tick":
                level = _level_field(d)
                session_id = _session_field(d)
                sla_ticks = _int_field(d, "sla_ticks")
                return self.send({"state": game.tick_session(level, sla_ticks, session_id=session_id)})
            if path == "/exec":
                level = _level_field(d)
                session_id = _session_field(d)
                cmd = d.get("command", "")
                if not isinstance(cmd, str) or not cmd.strip():
                    raise ValueError("Command cannot be empty")
                cmd = cmd.strip()[:300]
                history = d.get("history", [])
                if not isinstance(history, list):
                    history = []
                state = game.get_session_state(level, session_id=session_id)
                if not sarvam.has_key():
                    return self.send(
                        {
                            "command": cmd,
                            "output": game.offline_exec(level, cmd, session_id=session_id),
                            "mode": "text",
                            "state": state,
                        }
                    )
                try:
                    output = sarvam.run_diagnostic(
                        game.get_scenario(level),
                        cmd,
                        history=history,
                        extra_logs=state["extra_logs"],
                        current_metrics=state["metrics"],
                    )
                    mode = "llm"
                except Exception as err:
                    print("Sarvam exec error:", err)
                    output = game.offline_exec(level, cmd, session_id=session_id)
                    mode = "text"
                return self.send({"command": cmd, "output": output, "mode": mode, "state": state})
            if path == "/hint":
                level = _level_field(d)
                used = _int_field(d, "used")
                if used < 0:
                    raise ValueError("Invalid used count")
                lang = _lang_field(d)
                speaker = _speaker_field(d)
                tip = game.hint(level, used)
                payload = voice(tip or "No help this time. You've got this.", lang, speaker=speaker)
                return self.send(payload | {"hints_left": game.hints_remaining(level, used + 1)})
            if path == "/ask":
                level = _level_field(d)
                session_id = _session_field(d)
                lang = _lang_field(d, required=False)
                speaker = _speaker_field(d)
                question = d.get("question", "")
                if not isinstance(question, str) or not question.strip():
                    raise ValueError("Question cannot be empty")
                history = d.get("history", [])
                if not isinstance(history, list):
                    history = []
                question = question.strip()[:MAX_TEXT_CHARS]
                state = game.get_session_state(level, session_id=session_id)
                reply_lang = lang
                if d.get("auto_lang") and sarvam.has_key():
                    try:
                        lid = sarvam.identify_language(question)
                        if lid.get("language_code") in LANGS:
                            reply_lang = lid["language_code"]
                    except Exception as lid_err:
                        print("Sarvam LID warning:", lid_err)
                if not sarvam.has_key():
                    text = game.offline_teammate_reply(level, question, session_id=session_id)
                    return self.send({"text": text, "audio": None, "mode": "text", "lang": reply_lang, "state": state})
                try:
                    answer_text = sarvam.reply(
                        game.get_scenario(level),
                        question,
                        LANGS[reply_lang],
                        history=history,
                        extra_logs=state["extra_logs"],
                        current_metrics=state["metrics"],
                    )
                except Exception as err:
                    print("Sarvam reply error:", err)
                    answer_text = game.offline_teammate_reply(level, question, session_id=session_id)
                return self.send(
                    voice(answer_text, reply_lang, speaker=speaker, rephrase=False)
                    | {"lang": reply_lang, "state": state}
                )
            if path == "/checkin":
                level = _level_field(d)
                session_id = _session_field(d)
                s = game.get_scenario(level)
                state = game.get_session_state(level, session_id=session_id)
                phase = d.get("phase")
                lang = _lang_field(d, required=False)
                speaker = _speaker_field(d)
                topic = d.get("topic")
                if phase == "ask":
                    chosen_topic, fallback_q = game.offline_checkin_question(level, topic_key=topic, session_id=session_id)
                    if not sarvam.has_key():
                        return self.send(
                            {"text": fallback_q, "audio": None, "mode": "text", "topic": chosen_topic, "lang": lang, "state": state}
                        )
                    try:
                        q_text = sarvam.checkin_question(s, state, game.CHECKIN_PROMPT_MAP[chosen_topic], LANGS[lang])
                    except Exception as err:
                        print("Sarvam checkin question error:", sarvam.sanitize_error(err))
                        q_text = fallback_q
                    return self.send(
                        voice(q_text, lang, speaker=speaker, rephrase=False)
                        | {"topic": chosen_topic, "lang": lang, "state": state}
                    )
                if phase == "answer":
                    question = str(d.get("question", "")).strip()[:MAX_TEXT_CHARS]
                    answer = d.get("answer", "")
                    if not isinstance(answer, str) or not answer.strip():
                        raise ValueError("Answer cannot be empty")
                    answer = answer.strip()[:MAX_TEXT_CHARS]
                    topic_key = topic if topic in game.CHECKIN_PROMPT_MAP else ""
                    eval_lang = lang
                    if d.get("auto_lang") and sarvam.has_key():
                        try:
                            lid = sarvam.identify_language(answer)
                            if lid.get("language_code") in LANGS:
                                eval_lang = lid["language_code"]
                        except Exception as lid_err:
                            print("Sarvam LID warning:", sarvam.sanitize_error(lid_err))
                    evaluator_fn = (
                        (lambda scen, st, q_txt, ans_txt: sarvam.evaluate_checkin(scen, st, q_txt, ans_txt, LANGS[eval_lang]))
                        if sarvam.has_key()
                        else None
                    )
                    res = game.evaluate_checkin_defense(
                        level,
                        question,
                        answer,
                        evaluator=evaluator_fn,
                        topic_key=topic_key,
                        session_id=session_id,
                    )
                    res["lang"] = eval_lang
                    return self.send(res)
                raise ValueError(f"Unsupported checkin phase: {phase!r}")
            if path == "/translate":
                if not sarvam.has_key():
                    return self.send({"error": "Translation requires SARVAM_API_KEY."}, status=503)
                text = d.get("text", "")
                if not isinstance(text, str) or not text.strip():
                    raise ValueError("Text cannot be empty")
                target = _lang_field(d, key="target")
                source = d.get("source", "auto")
                if source != "auto" and source not in LANGS:
                    raise ValueError(f"Unsupported source language: {source!r}")
                mode = d.get("mode", "code-mixed")
                if mode not in TRANSLATE_MODES:
                    raise ValueError(f"Unsupported translate mode: {mode!r}")
                try:
                    translated = sarvam.translate(text, target, source_language_code=source, mode=mode)
                    return self.send({"text": translated, "target": target, "mode": mode})
                except Exception as err:
                    print("Sarvam translate error:", sarvam.sanitize_error(err))
                    return self.send({"error": "Translation failed."}, status=502)
            if path == "/fix":
                level = _level_field(d)
                session_id = _session_field(d)
                s = game.get_scenario(level)
                fix = _int_field(d, "fix")
                if not 0 <= fix < len(s["fixes"]):
                    raise ValueError(f"Invalid fix index: {fix}")
                reason = d.get("reason", "")
                if not isinstance(reason, str):
                    raise ValueError("Invalid reason")
                reason = reason[:MAX_TEXT_CHARS]
                lang = _lang_field(d, required=False)
                state_before = game.get_session_state(level, session_id=session_id)
                judge_fn = (
                    (lambda scen, fix_text, text: sarvam.judge(scen, fix_text, text, LANGS[lang]))
                    if sarvam.has_key()
                    else None
                )
                consequence_fn = None
                if isinstance(level, str) and sarvam.has_key():
                    consequence_fn = lambda scen, fix_text, _idx: sarvam.fix_consequence(
                        scen, fix_text, LANGS[lang], current_metrics=state_before["metrics"]
                    )
                return self.send(
                    game.check(
                        level,
                        fix,
                        reason,
                        judge=judge_fn,
                        consequence=consequence_fn,
                        session_id=session_id,
                    )
                )
            if path == "/history":
                return self.send(game.record_run(_client_field(data=d), d))
            if path == "/interview":
                level = _level_field(d)
                session_id = _session_field(d)
                s = game.get_scenario(level)
                fix = _int_field(d, "fix")
                orig_fix = game.resolve_fix_index(level, fix, session_id=session_id)
                phase = d.get("phase")
                lang = _lang_field(d, required=False)
                speaker = _speaker_field(d)
                fix_text = s["fixes"][orig_fix]
                if phase == "probe":
                    reason = str(d.get("reason", ""))[:MAX_TEXT_CHARS]
                    if not sarvam.has_key():
                        q_text = game.offline_interview_probe(level)
                    else:
                        try:
                            q_text = sarvam.interview_probe(s, fix_text, reason, LANGS[lang])
                        except Exception as err:
                            print("Sarvam interview probe error:", err)
                            q_text = game.offline_interview_probe(level)
                    return self.send(voice(q_text, lang, speaker=speaker, rephrase=False))
                if phase == "grade":
                    defense = d.get("defense", "")
                    if not isinstance(defense, str) or not defense.strip():
                        raise ValueError("Defense cannot be empty")
                    defense = defense.strip()[:MAX_TEXT_CHARS]
                    grader_fn = (
                        (lambda scen, f_text, ans: sarvam.interview_grade(scen, f_text, ans, LANGS[lang]))
                        if sarvam.has_key()
                        else None
                    )
                    return self.send(
                        game.check_interview_defense(
                            level,
                            fix,
                            defense,
                            grader=grader_fn,
                            session_id=session_id,
                        )
                    )
                raise ValueError(f"Unsupported interview phase: {phase!r}")
            if path == "/debrief":
                lang = _lang_field(d, required=False)
                speaker = _speaker_field(d)
                stats = d.get("stats", {})
                if not isinstance(stats, dict):
                    raise ValueError("Invalid stats")
                if not sarvam.has_key():
                    return self.send({"text": game.offline_debrief(stats), "audio": None, "mode": "text"})
                try:
                    summary = sarvam.debrief(stats, LANGS[lang])
                except Exception as err:
                    print("Sarvam debrief error:", err)
                    summary = game.offline_debrief(stats)
                return self.send(voice(summary, lang, speaker=speaker, rephrase=False))
            self.send({"error": "not found"}, status=404)
        except (ValueError, KeyError, IndexError, json.JSONDecodeError) as err:
            print("Bad request:", err)
            self.send({"error": "request failed"}, status=400)
        except Exception as err:
            print("Request failed:", err)
            self.send({"error": "internal error"}, status=500)


def create_server(host=None, port=None):
    bind_host = host if host is not None else os.environ.get("HOST", "0.0.0.0")
    bind_port = port if port is not None else int(os.environ.get("PORT", "8000"))
    return BlackBoxServer((bind_host, bind_port), Handler)


if __name__ == "__main__":
    sarvam.load_env()
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    httpd = create_server(host, port)
    print(f"BlackBox listening on http://{host}:{port} (sarvam={'on' if sarvam.has_key() else 'off'})", flush=True)

    def _shutdown(signum, frame):
        raise KeyboardInterrupt()

    signal.signal(signal.SIGTERM, _shutdown)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
