"""Reference pitch for the tone drill (build plan Phase 5, "Parselmouth").

    pipeline/.venv/bin/python pipeline/pitch.py        # writes content/pitch.json and the test fixture

Praat (through Parselmouth) tracks every one-syllable word's committed
recording, 10 ms frames, 75-500 Hz, autocorrelation method. The RAW frames are
stored, not a contour: the app normalises them with the same code that
normalises your voice (src/lib/pitch.ts contourFrom), so there is one
definition of "a contour" and nothing to keep in step.

Each entry names the MP3 it came from. The app ignores an entry whose file is
not the word's current recording, so regenerated audio can never be scored
against an old voice's curve.

tests/fixtures/pitch-crosscheck.json holds one word per tone as 16 kHz
samples with Praat's frames beside them. A vitest runs the browser's YIN
tracker on those samples and requires it to agree with Praat: the instrument
that scores your voice is checked against the reference instrument on real
Thai speech, not only on synthetic tones.
"""
from __future__ import annotations

import base64
import json
import sys
from pathlib import Path

import numpy as np
import parselmouth

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
AUDIO = ROOT / "public" / "audio"
OUT = CONTENT / "pitch.json"
FIXTURE = ROOT / "tests" / "fixtures" / "pitch-crosscheck.json"
STEP, FLOOR, CEILING = 0.01, 75.0, 500.0


def frames(path: Path) -> list[float]:
    snd = parselmouth.Sound(str(path))
    p = snd.to_pitch_ac(time_step=STEP, pitch_floor=FLOOR, pitch_ceiling=CEILING)
    return [round(float(f), 1) for f in p.selected_array["frequency"]]


def main() -> int:
    words = json.loads((CONTENT / "words.enriched.json").read_text(encoding="utf-8"))
    manifest = json.loads((CONTENT / "audio-manifest.json").read_text(encoding="utf-8"))
    out: dict[str, dict] = {}
    by_tone: dict[str, str] = {}
    for w in words:
        if len(w["syllables"]) != 1 or w["thai"] not in manifest:
            continue
        f = manifest[w["thai"]]
        hz = frames(AUDIO / f)
        if sum(1 for v in hz if v > 0) < 12:
            print(f"skip {w['thai']}: under 120 ms voiced", file=sys.stderr)
            continue
        out[w["thai"]] = {"file": f, "hz": hz}
        by_tone.setdefault(w["syllables"][0]["tone"], w["thai"])
    doc = {
        "tracker": f"Praat {parselmouth.PRAAT_VERSION} via Parselmouth {parselmouth.VERSION}: to_pitch_ac, {FLOOR:g}-{CEILING:g} Hz",
        "step": STEP,
        "words": dict(sorted(out.items())),
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

    fixture = {}
    for tone, thai in sorted(by_tone.items()):
        snd = parselmouth.Sound(str(AUDIO / out[thai]["file"])).resample(16000)
        pcm = np.clip(snd.values[0], -1, 1)
        fixture[thai] = {
            "tone": tone, "rate": 16000,
            "pcm16": base64.b64encode((pcm * 32767).astype("<i2").tobytes()).decode("ascii"),
            "praat": out[thai]["hz"],
        }
    FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE.write_text(json.dumps(fixture, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(out)} reference words; cross-check fixture: {', '.join(f'{t} {w}' for t, w in sorted(by_tone.items()))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
