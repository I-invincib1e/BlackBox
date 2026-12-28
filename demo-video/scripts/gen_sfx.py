"""Synthesize clean, royalty-free UI sound design WAVs for BlackBox demo."""
import math
from pathlib import Path
import random
import struct
import wave

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "sfx"
SR = 44100


def write_wav(name, samples):
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    peak = max((abs(s) for s in samples), default=1.0) or 1.0
    norm = min(1.0, 0.88 / peak)
    with wave.open(str(OUT_DIR / name), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        frames = bytearray()
        for s in samples:
            v = max(-32767, min(32767, int(s * norm * 32767)))
            frames.extend(struct.pack("<h", v))
        wf.writeframes(bytes(frames))


def make_click():
    n = int(SR * 0.05)
    out = []
    rng = random.Random(42)
    lp = 0.0
    for i in range(n):
        t = i / SR
        env = math.exp(-t * 115.0)
        body = math.sin(2 * math.pi * (190.0 * math.exp(-t * 45.0) + 90.0) * t)
        transient = (rng.random() * 2 - 1) * math.exp(-t * 380.0)
        lp = lp * 0.65 + transient * 0.35
        out.append((body * 0.65 + lp * 0.45) * env * 0.72)
    return out


def make_key():
    n = int(SR * 0.036)
    out = []
    rng = random.Random(99)
    lp = 0.0
    for i in range(n):
        t = i / SR
        env = math.exp(-t * 150.0)
        thock = math.sin(2 * math.pi * 135.0 * t)
        tick = (rng.random() * 2 - 1) * math.exp(-t * 420.0)
        lp = lp * 0.72 + tick * 0.28
        out.append((thock * 0.55 + lp * 0.5) * env * 0.48)
    return out


def make_whoosh():
    n = int(SR * 0.28)
    out = []
    rng = random.Random(7)
    lp = 0.0
    prev = 0.0
    for i in range(n):
        t = i / SR
        p = i / max(1, n - 1)
        env = math.sin(math.pi * p) ** 1.4
        noise = rng.random() * 2 - 1
        alpha = 0.08 + 0.22 * math.sin(math.pi * p)
        lp = lp * (1.0 - alpha) + noise * alpha
        hp = lp - prev * 0.85
        prev = lp
        out.append(hp * env * 0.55)
    return out


def make_alert():
    n = int(SR * 0.36)
    out = []
    for i in range(n):
        t = i / SR
        attack = min(1.0, t / 0.015)
        if t < 0.14:
            f = 587.33  # D5 muted
            env = attack * math.exp(-t * 10.0)
        else:
            f = 440.0  # A4 soft resolution
            dt = t - 0.14
            env = min(1.0, dt / 0.015) * math.exp(-dt * 11.0)
        sig = 0.75 * math.sin(2 * math.pi * f * t) + 0.25 * math.sin(2 * math.pi * f * 2 * t) * math.exp(-t * 14)
        out.append(sig * env * 0.42)
    return out


def make_success():
    n = int(SR * 0.48)
    out = []
    for i in range(n):
        t = i / SR
        env = min(1.0, t / 0.025) * math.exp(-t * 5.8)
        f1 = math.sin(2 * math.pi * 523.25 * t)
        f2 = math.sin(2 * math.pi * 783.99 * t) * min(1.0, max(0.0, (t - 0.04) / 0.04))
        out.append((0.6 * f1 + 0.45 * f2) * env * 0.42)
    return out


if __name__ == "__main__":
    write_wav("click.wav", make_click())
    write_wav("key.wav", make_key())
    write_wav("whoosh.wav", make_whoosh())
    write_wav("alert.wav", make_alert())
    write_wav("success.wav", make_success())
    print("SFX_GENERATED", sorted(p.name for p in OUT_DIR.glob("*.wav")))
