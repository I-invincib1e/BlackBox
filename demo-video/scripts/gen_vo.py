"""Synthesize Gemini 3.8 Flash TTS voiceover segments for BlackBox showcase."""
import base64
import json
import os
from pathlib import Path
import re
import struct
import time
import urllib.error
import urllib.request
import wave

ROOT = Path(__file__).resolve().parent.parent.parent
ENV_FILE = ROOT / ".env"
OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "vo"
URL = "https://generativelanguage.googleapis.com/v1beta/interactions"

SEGMENTS = [
    (
        "vo_01_intro.wav",
        "Outages hit teams harder than broken code. BlackBox is a voice-driven incident simulator powered by Sarvam AI across eleven Indian languages.",
    ),
    (
        "vo_02_guided.wav",
        "Click Guided First Incident to step into a safe Severity-One database outage before risking real production.",
    ),
    (
        "vo_03_call.wav",
        "Your teammate Ishita pages you live with customer symptoms. Hit Accept Call to lock into the engineering workspace.",
    ),
    (
        "vo_04_telemetry.wav",
        "Click Logs to verify checkout timeouts, then switch to Code to trace why empty carts skip releasing connections.",
    ),
    (
        "vo_05_consequence.wav",
        "Deploy the wrong band-aid — expanding the pool to one hundred — then run top in CLI Shell to watch Postgres saturate live at ninety-four percent CPU.",
    ),
    (
        "vo_06_fix.wav",
        "Switch back, pick try-finally, type your root cause, and deploy. Health turns green only after Sarvam verifies your reasoning.",
    ),
    (
        "vo_07_checkin.wav",
        "Open Lead Check-in to defend your canary verification metrics by voice or text, graded fairly on five communication criteria.",
    ),
    (
        "vo_08_end.wav",
        "Every run scores Resolution, Technical Reasoning, and Interview Readiness separately. Start your shift at blackbox-console-lake dot vercel dot app.",
    ),
]


def load_key():
    if os.environ.get("GEMINI_API_KEY", "").strip():
        return os.environ["GEMINI_API_KEY"].strip()
    if ENV_FILE.is_file():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == "GEMINI_API_KEY":
                return v.strip().strip('"').strip("'")
    raise RuntimeError("GEMINI_API_KEY missing from env and .env")


def wrap_wav_if_pcm(raw_bytes, mime_type="audio/L16;rate=24000"):
    if raw_bytes[:4] == b"RIFF":
        return raw_bytes
    m = re.search(r"rate=(\d+)", mime_type or "")
    rate = int(m.group(1)) if m else 24000
    n_samples = len(raw_bytes) // 2
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + n_samples * 2,
        b"WAVE",
        b"fmt ",
        16,
        1,
        1,
        rate,
        rate * 2,
        2,
        16,
        b"data",
        n_samples * 2,
    )
    return header + raw_bytes[: n_samples * 2]


def trim_wav_silence(wav_bytes, threshold=320, pad_ms=60):
    """Trim leading and trailing silence from WAV bytes cleanly so voice cues snap tight."""
    import io

    with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
        rate = wf.getframerate()
        n = wf.getnframes()
        raw = wf.readframes(n)
    samples = struct.unpack(f"<{n}h", raw)
    first = 0
    last = n - 1
    while first < n and abs(samples[first]) < threshold:
        first += 1
    while last > first and abs(samples[last]) < threshold:
        last -= 1
    pad = int(rate * pad_ms / 1000)
    start = max(0, first - pad)
    end = min(n, last + pad)
    trimmed = struct.pack(f"<{end - start}h", *samples[start:end])
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out_wf:
        out_wf.setnchannels(1)
        out_wf.setsampwidth(2)
        out_wf.setframerate(rate)
        out_wf.writeframes(trimmed)
    return buf.getvalue()


def synth_one(api_key, text, out_path):
    if out_path.is_file() and out_path.stat().st_size > 1000:
        trimmed = trim_wav_silence(out_path.read_bytes())
        out_path.write_bytes(trimmed)
        with wave.open(str(out_path), "rb") as wf:
            return wf.getnframes() / float(wf.getframerate())

    payload = {
        "model": "gemini-3.8-flash-tts",
        "input": [
            {
                "type": "user_input",
                "content": [
                    {
                        "type": "text",
                        "text": text,
                        "annotations": [
                            {
                                "type": "speech_metadata",
                                "style": "fast-paced, energetic, confident startup launch video narrator, punchy delivery",
                            }
                        ],
                    }
                ],
            }
        ],
        "response_format": {"type": "audio"},
        "generation_config": {
            "speech_config": [{"voice": "Charon"}],
        },
    }
    for attempt in range(4):
        req = urllib.request.Request(
            URL,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as res:
                data = json.load(res)
            break
        except urllib.error.HTTPError as err:
            body = err.read().decode("utf-8", errors="replace")[:400]
            if err.code == 429 and attempt < 3:
                wait_s = 25 if attempt == 0 else 35
                print(f"Rate-limited (429), sleeping {wait_s}s before retry...")
                time.sleep(wait_s)
                continue
            raise RuntimeError(f"Gemini TTS HTTP {err.code}: {body}") from err

    audio_b64 = None
    mime_type = ""
    for step in data.get("steps") or []:
        if step.get("type") == "model_output":
            for blk in step.get("content") or []:
                if blk.get("type") == "audio" and blk.get("data"):
                    audio_b64 = blk["data"]
                    mime_type = blk.get("mime_type", "")
    if not audio_b64:
        raise RuntimeError(f"Missing audio in response keys: {list(data.keys())}")

    wav_bytes = trim_wav_silence(wrap_wav_if_pcm(base64.b64decode(audio_b64), mime_type))
    out_path.write_bytes(wav_bytes)
    with wave.open(str(out_path), "rb") as wf:
        dur = wf.getnframes() / float(wf.getframerate())
    return dur


def main():
    api_key = load_key()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest = {}
    for fname, transcript in SEGMENTS:
        out = OUT_DIR / fname
        dur = synth_one(api_key, transcript, out)
        frames = int(round(dur * 60))
        manifest[fname] = {"duration_s": round(dur, 3), "frames_60fps": frames, "text": transcript}
        print(f"VO_CLIP {fname}: {dur:.2f}s ({frames} frames)")
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
