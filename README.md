# BlackBox

Fix 5 escalating production incidents while your teammate calls you live on an incident bridge. Early levels have hints; the final incident has none.
Built for the **Sarvam Year-End Hackathon** (*Learn a New Skill* track).

## Sarvam AI Stack

- **11 Languages (`bulbul:v3` + `saaras:v4` + `sarvam-105b-conversations`)**: English, Hindi, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi, and Odia, plus **Auto-Mic** (`language_code="unknown"`, `codemix`) and per-incident **Saaras v4 `keyterms`** for accurate recognition of technical terms (`pool.put`, `TimeoutError`, `orders.email`, `AUDIT_BUFFER`, `OOMKilled`).
- **8 Caller Voices (`bulbul:v3`)**: `priya`, `shubh`, `kavya`, `rahul`, `simran`, `aditya`, `shreya`, `rohan` with paced urgent delivery (`pace=1.05`).
- **Two-Way Teammate Bridge (`POST /ask`)**: Speak or type follow-up questions about logs, metrics, or deploys; your teammate responds with voice grounded strictly in the incident telemetry.
- **LLM Root-Cause Judge (`POST /fix`)**: `sarvam-105b-conversations` grades whether your spoken or typed explanation actually explains the mechanism rather than matching buzzwords.
- **Post-Shift Debrief (`POST /debrief`)**: Generates and speaks a personalized SRE postmortem scorecard when all 5 incidents are resolved.

## Run locally (Python 3.9+, zero third-party dependencies)

Put your Sarvam key in `.env` (already gitignored) or set `SARVAM_API_KEY`:

```bash
cp .env.example .env   # add SARVAM_API_KEY=your_key
python server.py       # http://localhost:8000
python -m unittest -v
```

Without `SARVAM_API_KEY`, BlackBox runs in **Text Fallback Mode** (deterministic replies, no voice audio or mic transcription, keyword-matching fallback).

## Smoke-test all Sarvam API calls

Once `SARVAM_API_KEY` is set in `.env` or your environment:

```bash
python sarvam.py
```

This tests `teammate` (`/v2/chat/completions`), `speak` (`bulbul:v3`), `transcribe` (`saaras:v4`), `reply` (two-way Q&A), and `judge` (JSON root-cause grading).

## Deploy (Docker — Render or Railway)

The repo includes `Dockerfile`, `.dockerignore`, `render.yaml`, and `railway.toml`. `server.py` binds to `HOST` (`0.0.0.0`) and `PORT` (default `8000`) and exposes `GET /health`.

- **Render**: Create a Web Service / Blueprint from the repo, set `SARVAM_API_KEY` in Environment Variables, and deploy.
- **Railway**: Create a Project from the GitHub repo, add `SARVAM_API_KEY` under Variables, and deploy.

## Layout

- `scenarios.json` — five escalating production incidents (`pool`, `slow`, `cache`, `retry`, `oom`)
- `game.py` — pure game rules & offline fallbacks
- `sarvam.py` — stdlib Sarvam AI client (chat v2, TTS bulbul:v3, STT saaras:v4, Q&A, LLM judge, debrief, `.env` loader)
- `server.py` — host-ready HTTP server (`/`, `/health`, `/start`, `/evidence`, `/hint`, `/ask`, `/fix`, `/debrief`, `/transcribe`)
- `static/index.html` — War-Room Bridge UI with live audio equalizer, transcript feed, SLA clock, score, and 28s mic recording
- `test_game.py` — unit & HTTP server integration tests
