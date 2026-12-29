#!/usr/bin/env python3
"""Generate the original Meera Foodi Rider incoming-request ringtone.

The melody, timbre and envelope are composed here from scratch (no sampled or
copied sounds) and written as a looping 16-bit mono WAV that Android plays on
the notification-ringtone stream while a trip request is counting down.

Run from apps/rider:  python3 tool/gen_offer_ring.py
"""
import math
import struct
import wave
from pathlib import Path

RATE = 44100
LENGTH_S = 2.4
PEAK = 0.46  # ~ -6.7 dBFS, clearly audible without clipping

# Original six-note Meera Foodi Rider motif (D major pentatonic, warm bells).
NOTES = [
    (0.00, 587.33),  # D5
    (0.18, 659.25),  # E5
    (0.36, 739.99),  # F#5
    (0.54, 880.00),  # A5
    (0.80, 987.77),  # B5
    (0.98, 1174.66),  # D6
    (1.26, 880.00),  # A5 (soft answer)
    (1.44, 739.99),  # F#5
]


def bell(freq, t, dur):
    """Warm mallet-bell envelope: plucked attack, gently decaying harmonics."""
    if t < 0 or t > dur:
        return 0.0
    attack = min(1.0, t / 0.008)
    decay = math.exp(-t / 0.42)
    body = math.sin(2 * math.pi * freq * t)
    shimmer = 0.34 * math.sin(2 * math.pi * freq * 2.0 * t) * math.exp(-t / 0.16)
    tine = 0.12 * math.sin(2 * math.pi * freq * 3.0 * t) * math.exp(-t / 0.07)
    release = 1.0
    if t > dur - 0.05:
        release = max(0.0, (dur - t) / 0.05)
    return attack * decay * release * (body + shimmer + tine)


def build():
    n = int(RATE * LENGTH_S)
    samples = [0.0] * n
    for start, freq in NOTES:
        dur = min(0.85, LENGTH_S - start)
        i0 = int(start * RATE)
        i1 = min(n, i0 + int(dur * RATE))
        for i in range(i0, i1):
            t = (i - i0) / RATE
            samples[i] += bell(freq, t, dur)
    # Soft echo for a phone-speaker friendly sparkle.
    delay = int(0.17 * RATE)
    wet = [0.0] * n
    for i in range(delay, n):
        wet[i] = samples[i - delay] * 0.22
    out = [samples[i] + wet[i] for i in range(n)]
    # Normalise peak and fade the last 200 ms so the loop joins cleanly.
    peak = max(abs(v) for v in out) or 1.0
    gain = PEAK / peak
    fade = int(0.20 * RATE)
    pcm = []
    for i, v in enumerate(out):
        if i >= n - fade:
            v *= max(0.0, (n - 1 - i) / fade)
        s = max(-1.0, min(1.0, v * gain))
        pcm.append(int(round(s * 32767)))
    return pcm


def main():
    root = Path(__file__).resolve().parent.parent
    dest = root / "assets" / "sounds" / "offer_ring.wav"
    dest.parent.mkdir(parents=True, exist_ok=True)
    pcm = build()
    with wave.open(str(dest), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", s) for s in pcm))
    print(f"wrote {dest} ({dest.stat().st_size} bytes, {LENGTH_S}s @ {RATE} Hz mono)")


if __name__ == "__main__":
    main()
