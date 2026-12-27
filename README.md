# BlackBox

Fix a broken production server while a teammate calls you. Level 1 has hints. Level 2 has none.
Built for the Sarvam Year-End Hackathon.

## Run locally (Python 3.9+, zero third-party dependencies)

Put your Sarvam key in `.env` (already gitignored) or set `SARVAM_API_KEY`:

```bash
cp .env.example .env   # or create .env with SARVAM_API_KEY=your_key
python server.py       # http://localhost:8000
python -m unittest -v
```

Windows PowerShell:

```powershell
$env:SARVAM_API_KEY="your_key"
python server.py
```

Without `SARVAM_API_KEY`, BlackBox runs in **Text Mode** (scripted text, no voice audio or mic transcription, keyword-matching fallback for explanations).

## Smoke-test all Sarvam API calls

Once `SARVAM_API_KEY` is set in `.env` or your environment:

```bash
python sarvam.py
```

This tests:
1. `sarvam-105b-conversations` (`/v2/chat/completions`) teammate dialogue
2. `bulbul:v3` (`/text-to-speech`, `language_code` + WAV) voice synthesis
3. `saaras:v4` (`/speech-to-text`, `codemix` / `transcribe`) audio transcription
4. `sarvam-105b-conversations` LLM root-cause judge (pass & reject cases)

## Deploy (Docker — Render or Railway)

The repo includes `Dockerfile`, `.dockerignore`, `render.yaml`, and `railway.toml`. `server.py` binds to `HOST` (`0.0.0.0`) and `PORT` (default `8000`) and exposes `GET /health`.

- **Render**: Create a new Web Service or Blueprint from the repo (detects `render.yaml` / `Dockerfile`), set `SARVAM_API_KEY` in Environment Variables, and deploy.
- **Railway**: Create a new Project from the GitHub repo (detects `railway.toml` / `Dockerfile`), add `SARVAM_API_KEY` under Variables, and deploy.

Test the container locally with Docker:

```bash
docker build -t blackbox .
docker run -p 8000:8000 -e SARVAM_API_KEY=your_key blackbox
```

## Layout

- `scenarios.json` — two simulated production incidents
- `game.py` — pure game rules & fallback explanation check
- `sarvam.py` — stdlib Sarvam AI client (chat v2, TTS bulbul:v3, STT saaras:v4, LLM judge, `.env` loader)
- `server.py` — host-ready HTTP server (`/`, `/health`, `/start`, `/evidence`, `/hint`, `/fix`, `/transcribe`)
- `static/index.html` — zero-build UI with audio playback and 28s mic recording
- `test_game.py` — unit & HTTP server integration tests
