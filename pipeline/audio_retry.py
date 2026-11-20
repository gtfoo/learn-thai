"""Re-record held items (content/audio-held.json) until one measures right.

    pipeline/.venv/bin/python pipeline/audio_retry.py        # dry run: worst-case cost
    pipeline/.venv/bin/python pipeline/audio_retry.py --go
    pipeline/.venv/bin/python pipeline/audio_retry.py --go ตั๋ว   # only the items named

Held items are rising-tone words the voice read falling. For each, variants
are tried in order, stopping at the first that passes:

  1. the word voice and model, plain (the original settings)
  2. the same, with a full stop after the text
  3. each other cast voice (content/characters.json), plain text
  4. the full Eleven v4 model, word voice, plain text

A "?" is never used: it would put a question's rise on the word, which passes
the measure without being the tone.

The measure is the Thai rising tone's shape: the rise from the dip (the lowest
point outside the final fifth) to the highest point after it, in semitones,
after a 5-frame smoothing. Calibrated 2026-11-20 on the 79 one-syllable seed
recordings (content/pitch.json): rising 6.1-9.6, mid 0-1.4, low 0-2.7,
falling 0-5.4. The pass mark 6.0 separates them. (High overlaps rising; this
check is only for rising words read falling or flat, which is what fails.)

A first version compared the end with the start and failed ผี, whose pitch
dips 94 Hz and rises to 125 Hz but starts at 129: the rising tone's dip was
invisible to it. It had only been checked on rising words that end high.

The held whole rhyme is tried only after its first word passes, with that
word's winning settings, and is judged on its first voiced stretch.

Every generation goes through audio.py's monthly guard and usage log. A
passing file is entered in content/audio-manifest.json under the item's own
text (not the variant's) and the item leaves the held list; a failing file is
deleted and the item stays held, its attempts written beside it.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import parselmouth

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audio as A  # noqa: E402

HELD = A.CONTENT / "audio-held.json"
PASS = 6.0
FULL_MODEL = "eleven_v4"


def rise(path: Path, first_run_only: bool = False) -> float | None:
    p = parselmouth.Sound(str(path)).to_pitch_ac(time_step=0.01, pitch_floor=75, pitch_ceiling=500)
    hz = p.selected_array["frequency"]
    if first_run_only:  # the first voiced stretch: gaps over 60 ms end it
        idx = np.flatnonzero(hz > 0)
        if not len(idx):
            return None
        end = idx[0]
        for i in idx[1:]:
            if i - end > 6:
                break
            end = i
        hz = hz[idx[0]: end + 1]
    return dip_rise(hz)


def dip_rise(hz) -> float | None:
    v = np.asarray(hz, dtype=float)
    v = v[v > 0]
    if len(v) < 12:
        return None
    st = 12 * np.log2(v / np.median(v))
    # Creaky voice is often tracked at half pitch for a run of frames (ฐอ:
    # 204 -> 101 99 98 89 -> 257 Hz). Fold any frame over 7 semitones from the
    # recording's median back by an octave, so the dip is kept, not invented.
    st = np.where(st < -7, st + 12, np.where(st > 7, st - 12, st))
    # Any isolated jump left is dropped, as the app's contourFrom does: a frame
    # over 7 semitones from its neighbourhood's median.
    keep = [abs(x - np.median(st[max(0, k - 5): k + 6])) <= 7 for k, x in enumerate(st)]
    st = st[np.array(keep)]
    if len(st) < 12:
        return None
    st = np.convolve(st, np.ones(5) / 5, mode="valid")
    i = int(np.argmin(st[: int(len(st) * 0.8)]))
    return round(float(st[i:].max() - st[i]), 1)


def variants(text: str, voice: str, model: str, cast: list[str]) -> list[tuple[str, str, str]]:
    return [(text, voice, model), (text + ".", voice, model), *[(text, v, model) for v in cast if v != voice], (text, voice, FULL_MODEL)]


def main(argv: list[str]) -> int:
    env = A.load_env()
    key, voice, model = env.get("ELEVENLABS_API_KEY"), env.get("ELEVENLABS_VOICE_ID"), env.get("ELEVENLABS_MODEL_ID")
    if not (key and voice and model):
        print("ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID and ELEVENLABS_MODEL_ID are needed in pipeline/.env")
        return 2
    cast = [c["voice"] for c in json.loads((A.CONTENT / "characters.json").read_text(encoding="utf-8"))["characters"]]
    held = json.loads(HELD.read_text(encoding="utf-8"))
    only = [a for a in argv if not a.startswith("--")]  # retry just these, if named
    items = [t for t in held if not t.startswith("_") and (not only or t in only)]
    words = [t for t in items if " " not in t]
    lines = [t for t in items if " " in t]
    cap = int(env.get("AUDIO_MONTHLY_CAP", A.DEFAULT_CAP))
    now = datetime.now(timezone.utc)
    month = now.strftime("%Y-%m")
    worst = sum(len(t) + len(t) + 1 + len(t) * (len(cast) - 1) + len(t) for t in words) + sum(len(t) for t in lines)
    print(f"{len(words)} words, {len(lines)} line(s); worst case {worst} characters. {month}: {A.month_spent(month)} of {cap} spent.")
    if "--go" not in argv:
        print("dry run; nothing spent. Re-run with --go.")
        return 0
    if A.month_spent(month) + worst > cap:
        print(f"refused: worst case would pass the cap {cap}")
        return 1

    manifest = json.loads(A.MANIFEST.read_text(encoding="utf-8"))
    won: dict[str, tuple[str, str]] = {}

    def attempt(item: str, text: str, v: str, m: str, first_run: bool = False) -> float | None:
        f = A.file_name(text, v, m)
        path = A.OUT / f
        if not path.exists():
            body = A.synthesize_elevenlabs(text, v, m, key)
            path.write_bytes(body)
            with A.USAGE.open("a", encoding="utf-8") as u:
                u.write(json.dumps({"at": now.isoformat(timespec="seconds"), "month": month, "thai": text, "chars": len(text),
                                    "file": f, "model": m, "voice": v, "retry_of": item}, ensure_ascii=False) + "\n")
        r = rise(path, first_run)
        ok = r is not None and r >= PASS
        print(f"  {item}: {text!r} voice {v[:4]}… {m}: {r if r is not None else 'unreadable'} {'PASS' if ok else 'fail'}")
        if ok:
            manifest[item] = f
        elif f not in manifest.values():
            path.unlink()
        return r if ok else None

    for item in words:
        tries = []
        for text, v, m in variants(item, voice, model, cast):
            r = attempt(item, text, v, m)
            tries.append(f"{text} {v[:4]} {m}")
            if r is not None:
                won[item] = (v, m)
                held.pop(item)
                break
        else:
            held[item] = held[item].split(" | ")[0] + " | retried 2026-11-20, all failed: " + "; ".join(tries)
    for line in lines:
        first = line.split(" ")[0]
        if first not in won:
            print(f"  {line}: kept held, its first word {first} still fails")
            continue
        v, m = won[first]
        if attempt(line, line, v, m, first_run=True) is not None:
            held.pop(line)
    A.MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    HELD.write_text(json.dumps(held, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    left = [t for t in held if not t.startswith("_")]
    print(f"fixed {sum(1 for t in items if t not in held)} of {len(items)}; still held: {' '.join(left) or 'none'}. {month}: {A.month_spent(month)} of {cap}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
