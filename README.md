# BlackBox

**Live Demo:** https://blackbox-console-lake.vercel.app (`GET /health` -> `{"ok": true, "sarvam": true}`)

Interactive SRE incident simulator, custom outage lab, diagnostic shell, and mock on-call interviewer powered by **Sarvam AI** across **11 languages**.
Built for the **Sarvam Year-End Hackathon** (*Learn a New Skill* track).

![BlackBox live walkthrough — Custom Incident Lab, Mayura translation, CLI Shell, Teammate Bridge & Interview Mode](assets/demo.gif)

## Why BlackBox

- **Infinite Custom Incident Lab (`POST /generate`) & Drill from Your Postmortem (`POST /postmortem-drill`)**: Type *any* tech stack or upload an incident postmortem PDF (up to 4 MB) — **Sarvam Document AI (`/doc-ai/v1/job/parse`)** extracts the document safely as untrusted data and `sarvam-105b-conversations` builds a voice-acted debugging drill from it.
- **Interactive Diagnostic Shell (`POST /exec`)**: Don't just read static tabs — run real CLI diagnostics (`git log -n 3`, `top`, `curl -i /health`, `EXPLAIN`, `kubectl get pods`) inside the terminal and get telemetry-consistent stdout/stderr.
- **Unified Simulation State & Consequences (`POST /fix`, `POST /exec`, `POST /evidence`, `POST /ask`)**: Every subsystem reads the same authoritative server-side session state (`sessions` SQLite table). Deploying a wrong fix—such as raising DB pool size to `100/100`—immediately mutates health, error rates, live logs, telemetry metrics, diagnostic `top`/`tail`/`curl` shell output, and AI teammate responses together.
- **Spoiler-Free Mastery & Persistent History (`SQLite` + `/history`)**: Tracks completed shifts, custom drills, Personal Best scores, clean-solve percentages, interview readiness trends, and custom scenarios in `blackbox.db`. Mastery tags show broad domain areas (`Database Pool`, `SQL Querying`, `Caching`, `Reliability`, `Runtime Memory`) before an incident is attempted and reveal exact skills only after practice.
- **Mock On-Call Interview Mode (`POST /interview`)**: After fixing an incident, defend your rollout strategy, canary checks, and rollback triggers to an AI Staff Lead (`bulbul:v4-flash` voice + rubric grading) for a **Hire Readiness Scorecard**.
- **Full Sarvam Voice & Multilingual Stack**:
  - **11 Languages (`bulbul:v4-flash`, `saaras:v4`, `mayura:v1`, `/text-lid`, `sarvam-105b-conversations`)**: English, Hindi, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi, and Odia.
  - **Auto-Mic + `saaras:v4` `keyterms`**: Detects spoken Indian/code-mixed language via `language_code="unknown"` + `/text-lid` so your teammate replies and speaks back in the language you used, biased with per-incident technical `keyterms`.
  - **8 Caller Personas (`bulbul:v4-flash`, `pace=1.06`)** and one-click **Mayura v1 Code-Mixed Translation (`POST /translate`)**.

## Run locally (Python 3.9+, zero third-party dependencies)

Put your Sarvam key in `.env` (already gitignored) or set `SARVAM_API_KEY`:

```bash
cp .env.example .env   # add SARVAM_API_KEY=your_key
python server.py       # http://localhost:8000
python -m unittest -v
```

Without `SARVAM_API_KEY`, BlackBox runs in **Text Fallback Mode** across the 5 built-in incidents, offline CLI shell, and offline interview rubric.

## Smoke-test all Sarvam API calls

```bash
python sarvam.py
```

Verifies `teammate` (`/v2/chat/completions`), `speak` (`bulbul:v4-flash`), `transcribe` (`saaras:v4` + `keyterms`), `identify_language` (`/text-lid`), `translate` (`mayura:v1`), `reply`, `run_diagnostic`, and `judge`.

## Deploy (Docker — Vercel Container Runtime, Render, or Railway)

Includes `Dockerfile`, `Dockerfile.vercel`, `.dockerignore`, `render.yaml`, and `railway.toml`. `server.py` binds to `HOST` (`0.0.0.0`) and `PORT` (default `8000`) and exposes `GET /health`.

- **Vercel Containers (Live)**: `https://blackbox-console-lake.vercel.app` (uses `Dockerfile.vercel` with `PORT=80`, `BLACKBOX_DB=/tmp/blackbox.db`, `BLACKBOX_TRUST_PROXY=1`).
- **Rate Limits**: All Sarvam-backed routes enforce per-IP (`BLACKBOX_IP_RPM=60`, `BLACKBOX_IP_DAILY=250`) and persisted global daily (`BLACKBOX_GLOBAL_DAILY=2000`) caps using proxy-safe `X-Forwarded-For` extraction (`BLACKBOX_TRUST_PROXY=auto`, `BLACKBOX_PROXY_HOPS=1`).
- **Render**: Create a Web Service / Blueprint from the repo, add `SARVAM_API_KEY` in Environment Variables, and deploy.
- **Railway**: Create a Project from the GitHub repo, add `SARVAM_API_KEY` under Variables, and deploy.

## Layout

- `scenarios.json` — five built-in escalating production incidents (`pool`, `slow`, `cache`, `retry`, `oom`)
- `game.py` — scenario validation, SQLite persistence (`custom_scenarios`, `sessions`, `runs`, `mastery`), causal fallback checks & offline simulation
- `sarvam.py` — stdlib Sarvam AI client (generator, shell sim, interview probe/grade, chat v2, `bulbul:v4-flash`, `saaras:v4` + `keyterms`, `/text-lid`, `mayura:v1`, `.env` loader)
- `server.py` — host-ready HTTP server (`/`, `/health`, `/history`, `/start`, `/generate`, `/postmortem-drill`, `/evidence`, `/tick`, `/exec`, `/hint`, `/ask`, `/translate`, `/fix`, `/interview`, `/debrief`, `/transcribe`)
- `static/index.html` — semantic HTML shell (Mission Control, Glassmorphism Call Modal, 3-Pane Workspace with Focus Mode, Postmortem Report)
- `static/styles.css` — Industrial Minimalist + Technical Swiss + Glassmorphism stylesheet
- `static/app.js` + `static/js/{api,voice,terminal,history,guide}.js` — modular vanilla ES frontend client (session sync, focus toggles, 6-step guided walkthrough, audio/mic recording, consequences & history)
- `test_game.py` — unit & HTTP server integration tests
