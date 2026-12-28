# BlackBox

**Live Demo:** https://blackbox-console-lake.vercel.app (`GET /health` -> `{"ok": true, "sarvam": true}`)

Interactive SRE incident simulator, custom outage lab, diagnostic shell, and mock on-call interviewer powered by **Sarvam AI** across **11 languages**.
Built for the **Sarvam Year-End Hackathon** (*Learn a New Skill* track).

![BlackBox live walkthrough — Custom Incident Lab, Mayura translation, CLI Shell, Teammate Bridge & Interview Mode](assets/demo.gif)

**[Watch the 64s Voiceover Product Showcase (1080p60 MP4)](assets/blackbox-showcase.mp4)** — narrated walkthrough generated with Gemini TTS (`gemini-3.8-flash-tts`) + Remotion covering the Guided Incident workflow, live `100/100` CLI consequences, `try/finally` recovery, Lead Check-in, and 3-axis scoring.

## Why BlackBox

- **Guided First Incident & Relaxed Timer (`Disable Time Pressure`)**: Step-by-step beginner walkthrough explaining Logs vs. Metrics vs. Code evidence and band-aid trade-offs (`10→100`), with an optional toggle to pause SLA countdown decay while learning.
- **Fair Causal Grading & Ungraded Self-Assessment (`POST /fix`)**: Shuffles fix choices per server session while preserving authoritative fix mapping, rejects empty/dismissive/negated stubs preflight, accepts valid Hindi, Marathi, English, and code-mixed explanations via `sarvam-105b-conversations`, and drops cleanly into **Ungraded** mode (`+0 pts`, showing a reference `self_check` answer) when AI grading is offline.
- **Grounded Incident Communication Check-In (`POST /checkin`)**: Teammate asks state-grounded check-in prompts (*Who is affected?*, *What have you confirmed?*, *What remains uncertain?*, *What is your next action?*, *Should we escalate?*, *How will you verify recovery?*) and grades spoken or typed responses across 5 dimensions (*Evidence Used*, *Technical Accuracy*, *Handling Uncertainty*, *Decision Safety*, *Communication Clarity*) without penalizing accents, grammar, or language choice.
- **3-Axis Engineering Postmortem Report**: Separates **1. Incident Resolution**, **2. Technical Reasoning**, and **3. Interview Performance** on the final scorecard so mitigation speed, root-cause understanding, and rollout safety are evaluated independently.
- **Infinite Custom Incident Lab (`POST /generate`) & Drill from Your Postmortem (`POST /postmortem-drill`)**: Type *any* tech stack or upload an incident postmortem PDF (up to 4 MB) — **Sarvam Document AI (`/doc-ai/v1/job/parse`)** extracts the document safely as untrusted data and `sarvam-105b-conversations` builds a voice-acted debugging drill from it.
- **Interactive Diagnostic Shell (`POST /exec`)**: Don't just read static tabs — run real CLI diagnostics (`git log -n 3`, `top`, `curl -i /health`, `EXPLAIN`, `kubectl get pods`) inside the terminal and get telemetry-consistent stdout/stderr.
- **Unified Simulation State & Consequences (`POST /fix`, `POST /exec`, `POST /evidence`, `POST /ask`)**: Every subsystem reads the same authoritative server-side session state (`sessions` SQLite table). Deploying a wrong fix—such as raising DB pool size to `100/100`—immediately mutates health, error rates, live logs, telemetry metrics, diagnostic `top`/`tail`/`curl` shell output, and AI teammate responses together.
- **Spoiler-Free Mastery & Validated History (`SQLite` + `/history`)**: Tracks completed shifts, custom drills, Personal Best scores, clean-solve percentages, interview readiness trends, and custom scenarios in `blackbox.db` (input-validated and capped at `50` runs per client profile). Mastery tags show broad domain areas before an incident is attempted and reveal exact skills only after practice.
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

Runs 11 checks verifying `teammate` (`/v2/chat/completions`), `speak` (`bulbul:v4-flash`), `transcribe` (`saaras:v4` + `keyterms` in English, Hindi, and code-mixed), `identify_language` (`/text-lid`), `translate` (`mayura:v1`), `reply`, `run_diagnostic`, `judge`, `generate_scenario`, `interview_probe`, and `interview_grade`.

## Deploy (Docker — Vercel Container Runtime, Render, or Railway)

Includes `Dockerfile`, `Dockerfile.vercel`, `.dockerignore`, `render.yaml`, and `railway.toml`. `server.py` binds to `HOST` (`0.0.0.0`) and `PORT` (default `8000`) and exposes `GET /health`.

- **Vercel Containers (Live)**: `https://blackbox-console-lake.vercel.app` (uses `Dockerfile.vercel` with `PORT=80`, `BLACKBOX_DB=/tmp/blackbox.db`, `BLACKBOX_TRUST_PROXY=1`).
- **Rate Limits & Budgets**: All Sarvam-backed routes enforce per-IP (`BLACKBOX_IP_RPM=60`, `BLACKBOX_IP_DAILY=250`), generation-specific (`BLACKBOX_GEN_RPM=8`, `BLACKBOX_GEN_DAILY=30` on `/generate` and `/postmortem-drill`), and persisted global daily (`BLACKBOX_GLOBAL_DAILY=2000`) caps using proxy-safe `X-Forwarded-For` extraction (`BLACKBOX_TRUST_PROXY=auto`, `BLACKBOX_PROXY_HOPS=1`).
- **Payload Caps & Credential Hygiene**: Request sizes are capped at `32 KB` (JSON), `3 MB` (audio uploads on `/transcribe`), and `4 MB` (PDF uploads on `/postmortem-drill`). `.env` is excluded by `.gitignore`, `.dockerignore`, and `.vercelignore`, and API error strings sanitize any key tokens.
- **Deployment Limitations**:
  - `Dockerfile.vercel` places SQLite at `/tmp/blackbox.db`: active sessions, custom generated drills, history, and daily quota counters reset on container cold starts or scale-to-zero and are not shared across multiple replicas. Use single-instance deployment with a persistent `/data` volume (`Dockerfile`) or migrate state/rate counters to managed Postgres/Redis before scaling out horizontally.
  - Per-IP sliding 60s RPM windows (`_IP_WINDOWS` / `_GEN_WINDOWS`) live in process memory per server worker.
- **Render**: Create a Web Service / Blueprint from the repo, add `SARVAM_API_KEY` in Environment Variables, and deploy.
- **Railway**: Create a Project from the GitHub repo, add `SARVAM_API_KEY` under Variables, and deploy.

## Layout

- `scenarios.json` — five built-in escalating production incidents (`pool`, `slow`, `cache`, `retry`, `oom`)
- `game.py` — scenario validation, SQLite persistence (`custom_scenarios`, `sessions`, `runs`, `mastery`), causal fallback checks & offline simulation
- `sarvam.py` — stdlib Sarvam AI client (generator, shell sim, check-in evaluator, interview probe/grade, chat v2, `bulbul:v4-flash`, `saaras:v4` + `keyterms`, `/text-lid`, `mayura:v1`, `.env` loader & secret-redacting timeouts)
- `server.py` — host-ready HTTP server (`/`, `/health`, `/history`, `/start`, `/generate`, `/postmortem-drill`, `/evidence`, `/tick`, `/exec`, `/hint`, `/ask`, `/checkin`, `/translate`, `/fix`, `/interview`, `/debrief`, `/transcribe`)
- `static/index.html` — semantic HTML shell (Mission Control, Glassmorphism Call Modal, 3-Pane Workspace with Focus Mode, 3-Axis Postmortem Report)
- `static/styles.css` — Industrial Minimalist + Technical Swiss + Glassmorphism stylesheet
- `static/app.js` + `static/js/{api,voice,terminal,history,guide}.js` — modular vanilla ES frontend client (session sync, focus toggles, 6-step guided walkthrough, communication check-in, timer pause, audio/mic recording, consequences & history)
- `test_game.py` — 32 unit & HTTP server integration tests (offline fallback, rate limits, history validation, mocked Sarvam integration)
- `demo-video/` & `assets/blackbox-showcase.mp4` — Remotion source + `1080p60` showcase video with Gemini TTS voiceover and synthesized UI SFX
