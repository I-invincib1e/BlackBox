# BlackBox

Interactive SRE incident simulator, custom outage lab, diagnostic shell, and mock on-call interviewer powered by **Sarvam AI** across **11 languages**.
Built for the **Sarvam Year-End Hackathon** (*Learn a New Skill* track).

![BlackBox live walkthrough — Custom Incident Lab, Mayura translation, CLI Shell, Teammate Bridge & Interview Mode](assets/demo.gif)

## Why BlackBox

- **Infinite Custom Incident Lab (`POST /generate`)**: Type *any* tech stack or outage (`Kubernetes CrashLoopBackOff`, `Postgres Deadlock`, `Redis Stampede`, `Kafka Lag`) + seniority (`Junior`, `Senior`, `Staff`) — `sarvam-105b-conversations` (`json_schema`) generates a full, voice-acted incident drill on demand.
- **Interactive Diagnostic Shell (`POST /exec`)**: Don't just read static tabs — run real CLI diagnostics (`git log -n 3`, `top`, `curl -i /health`, `EXPLAIN`, `kubectl get pods`) inside the terminal and get telemetry-consistent stdout/stderr.
- **Dynamic System State & Consequences (`POST /fix`)**: Bad deploys aren't just "try again"—restarting clears pools briefly before re-exhausting them, raising pool size saturates Postgres CPU (`100/100`), service health & error rates degrade under bad fixes and SLA delay, and Logs/Metrics/Shell/Teammate Q&A all react to the mutated state.
- **Persistent Performance & Learning History**: Tracks past shifts, custom drills, Personal Best scores, clean-solve percentages, interview readiness trends, and category mastery (`Connection Leaks`, `SQL Indexing`, `Cache Keys`, `Retry Storms`, `Memory Leaks`, plus custom topics).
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

## Deploy (Docker — Render or Railway)

Includes `Dockerfile`, `.dockerignore`, `render.yaml`, and `railway.toml`. `server.py` binds to `HOST` (`0.0.0.0`) and `PORT` (default `8000`) and exposes `GET /health`.

- **Render**: Create a Web Service / Blueprint from the repo, add `SARVAM_API_KEY` in Environment Variables, and deploy.
- **Railway**: Create a Project from the GitHub repo, add `SARVAM_API_KEY` under Variables, and deploy.

## Layout

- `scenarios.json` — five built-in escalating production incidents (`pool`, `slow`, `cache`, `retry`, `oom`)
- `game.py` — scenario validation, custom scenario store, game rules & offline fallbacks
- `sarvam.py` — stdlib Sarvam AI client (generator, shell sim, interview probe/grade, chat v2, `bulbul:v4-flash`, `saaras:v4` + `keyterms`, `/text-lid`, `mayura:v1`, `.env` loader)
- `server.py` — host-ready HTTP server (`/`, `/health`, `/start`, `/generate`, `/evidence`, `/exec`, `/hint`, `/ask`, `/translate`, `/fix`, `/interview`, `/debrief`, `/transcribe`)
- `static/index.html` — semantic HTML shell (Mission Control, Glassmorphism Call Modal, 3-Pane Workspace, Postmortem Report)
- `static/styles.css` — Industrial Minimalist + Technical Swiss + Glassmorphism stylesheet
- `static/app.js` — interactive frontend state, audio/mic recording, shell, consequences & history client
- `test_game.py` — unit & HTTP server integration tests
