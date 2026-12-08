"""Word audio from ElevenLabs, cached by content hash, behind a credit guard.

    pipeline/.venv/bin/python pipeline/audio.py           # dry run: plan and cost, spends nothing
    pipeline/.venv/bin/python pipeline/audio.py --go      # generate what is missing
    pipeline/.venv/bin/python pipeline/audio.py models    # which models list Thai
    pipeline/.venv/bin/python pipeline/audio.py spoken --go   # sentences and lines, each in its speaker's voice
    pipeline/.venv/bin/python pipeline/audio.py letters --go  # letter name syllables, keywords, class rhymes

Reads pipeline/.env (gitignored): ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID,
ELEVENLABS_MODEL_ID, and optionally AUDIO_MONTHLY_CAP (default 18000).

The rules, each from the build plan's credit budget:
  - A file is named sha256(model, voice, text).mp3, so nothing is ever
    generated twice, and changing the voice or model makes new files rather
    than silently overwriting the old ones.
  - Credits are counted BEFORE a batch: if this month's logged spend plus
    the batch would pass the cap, the whole batch is refused and nothing is
    spent. Only cache misses count.
  - Every successful generation is appended to content/audio-usage.jsonl at
    once (committed: it is the spend record), and content/audio-manifest.json
    maps each word to its file. The manifest ships in the release, and the
    app reads it.
  - Thai only. The English side never gets audio.
  - Characters are counted as Python code points, tone marks included. That
    is how a Thai string's length reads to any API, and it never undercounts.

Audio files go to public/audio/ and are COMMITTED (owner's decision,
2026-11-12): GitHub is their backup, and every deploy ships them with the
app, so no key or copy step is needed. Names are content hashes, so a file
never changes once committed. Never rewrite or delete one that a manifest
points at.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
OUT = ROOT / "public" / "audio"
USAGE = CONTENT / "audio-usage.jsonl"
MANIFEST = CONTENT / "audio-manifest.json"
# Sentences and character lines, keyed "speaker:thai": the same words from two
# speakers are two recordings, and must never share an entry.
SPOKEN = CONTENT / "audio-spoken.json"
API = "https://api.elevenlabs.io/v1"
DEFAULT_CAP = 18000


class BudgetExceeded(Exception):
    pass


def load_env(path: Path = ROOT / "pipeline" / ".env") -> dict[str, str]:
    env = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip()
    return env


def file_name(text: str, voice: str, model: str) -> str:
    return hashlib.sha256(f"{model}\n{voice}\n{text}".encode("utf-8")).hexdigest() + ".mp3"


def month_spent(month: str, usage: Path = USAGE) -> int:
    if not usage.exists():
        return 0
    total = 0
    for line in usage.read_text(encoding="utf-8").splitlines():
        if line.strip():
            rec = json.loads(line)
            if rec["month"] == month:
                total += rec["chars"]
    return total


def plan(words: list[str], voice: str, model: str, out: Path = OUT) -> list[tuple[str, str]]:
    """(thai, file) for every word whose file does not exist yet."""
    return [(w, f) for w in words if not (out / (f := file_name(w, voice, model))).exists()]


def synthesize_elevenlabs(text: str, voice: str, model: str, key: str) -> bytes:
    req = urllib.request.Request(
        f"{API}/text-to-speech/{voice}?output_format=mp3_44100_64",
        data=json.dumps({"text": text, "model_id": model}).encode("utf-8"),
        headers={"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        ctype = r.headers.get("Content-Type", "")
        body = r.read()
    if not ctype.startswith("audio/") or not body:
        raise RuntimeError(f"ElevenLabs returned {ctype or 'no content type'}, {len(body)} bytes, not audio")
    return body


def generate(words: list[str], voice: str, model: str, synth, cap: int = DEFAULT_CAP, now: datetime | None = None,
             out: Path = OUT, usage: Path = USAGE, manifest: Path = MANIFEST) -> dict:
    now = now or datetime.now(timezone.utc)
    month = now.strftime("%Y-%m")
    todo = plan(words, voice, model, out)
    cost = sum(len(w) for w, _ in todo)
    spent = month_spent(month, usage)
    if spent + cost > cap:
        raise BudgetExceeded(f"{month}: {spent} spent + {cost} for {len(todo)} word(s) = {spent + cost} > cap {cap}; nothing generated")

    out.mkdir(parents=True, exist_ok=True)
    mf = json.loads(manifest.read_text(encoding="utf-8")) if manifest.exists() else {}
    done = 0
    for w in words:  # cache hits still get a manifest entry
        f = file_name(w, voice, model)
        if (out / f).exists():
            mf[w] = f
    for w, f in todo:
        body = synth(w, voice, model)
        tmp = out / (f + ".partial")
        tmp.write_bytes(body)
        tmp.rename(out / f)  # a crash leaves .partial, never a truncated .mp3 that the cache would trust
        with usage.open("a", encoding="utf-8") as u:
            u.write(json.dumps({"at": now.isoformat(timespec="seconds"), "month": month, "thai": w, "chars": len(w),
                                "file": f, "model": model, "voice": voice}, ensure_ascii=False) + "\n")
        mf[w] = f
        manifest.write_text(json.dumps(mf, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
        done += 1
    manifest.write_text(json.dumps(mf, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    return {"generated": done, "chars": cost, "cached": len(words) - len(todo), "month_total": spent + cost}


def thai_models(key: str) -> list[str]:
    req = urllib.request.Request(f"{API}/models", headers={"xi-api-key": key})
    with urllib.request.urlopen(req, timeout=30) as r:
        models = json.load(r)
    return [
        f"{m['model_id']}  ({m.get('name', '')})"
        for m in models
        if m.get("can_do_text_to_speech") and any(l.get("language_id") == "th" for l in m.get("languages", []))
    ]


def spoken_items() -> list[tuple[str, str]]:
    """(speaker, thai) for every validated sentence, character line and dialogue line."""
    sentences = json.loads((CONTENT / "sentences.json").read_text(encoding="utf-8"))
    lines = json.loads((CONTENT / "lines.json").read_text(encoding="utf-8"))["finish"]
    dialogue = [ln for d in json.loads((CONTENT / "dialogues.json").read_text(encoding="utf-8")) for ln in d["lines"]] if (CONTENT / "dialogues.json").exists() else []
    return list(dict.fromkeys((x["speaker"], x["thai"]) for x in [*sentences, *lines, *dialogue]))


def generate_spoken(model: str, synth, cap: int = DEFAULT_CAP, go: bool = False, out: Path = OUT, usage: Path = USAGE, spoken: Path = SPOKEN) -> dict:
    cast = {c["id"]: c for c in json.loads((CONTENT / "characters.json").read_text(encoding="utf-8"))["characters"]}
    items = spoken_items()
    missing_voice = sorted({sp for sp, _ in items if not cast.get(sp, {}).get("voice")})
    if missing_voice:
        raise ValueError(f"no voice for: {', '.join(missing_voice)}")
    by_voice: dict[str, list[str]] = {}
    for sp, thai in items:
        by_voice.setdefault(cast[sp]["voice"], []).append(thai)
    todo = [(t, v) for v, ts in by_voice.items() for t, _ in plan(ts, v, model, out)]
    cost = sum(len(t) for t, _ in todo)
    if not go:
        return {"items": len(items), "to_generate": len(todo), "chars": cost}
    import tempfile
    with tempfile.TemporaryDirectory() as scratch:  # never in public/audio: it would ship and be served
        for v, ts in by_voice.items():
            # The guard counts each voice's batch against the month as it goes.
            generate(ts, v, model, synth, cap=cap, out=out, usage=usage, manifest=Path(scratch) / f"manifest-{v}.json")
    mf = {f"{sp}:{thai}": file_name(thai, cast[sp]["voice"], model) for sp, thai in items}
    missing = [k for k, f in mf.items() if not (out / f).exists()]
    if missing:
        raise RuntimeError(f"generated, but files missing for {missing[:3]}")
    spoken.write_text(json.dumps(mf, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    return {"items": len(items), "generated": len(todo), "chars": cost}


def letter_items() -> list[str]:
    """What the script lessons show besides seed words, in the word voice: every
    letter's name syllable (กอ, ขอ) and keyword (ไข่, โซ่) from the verified
    tone chart, obsolete letters excepted, each vowel's first example word,
    and the class rhymes
    (content/mnemonics.json), each word alone and each whole line, read with a
    space between words so the voice pauses."""
    script = json.loads((CONTENT / "script.json").read_text(encoding="utf-8"))
    rhymes = json.loads((CONTENT / "mnemonics.json").read_text(encoding="utf-8"))
    obsolete = {c["letter"] for c in script["consonants"] if c.get("obsolete")}
    out = [e["thai"] for e in script["tone_examples"]
           if e["source"] in ("letter sound", "letter keyword") and not any(ch in obsolete for ch in e["thai"])]
    # The tone chart's mai tri and mai chattawa examples: the tone-mark card plays one per cell.
    out += [e["thai"] for e in script["tone_examples"] if e["mark"] in ("\u0e4a", "\u0e4b")]
    # Each vowel's first example word: the vowel questions and intros play it.
    out += [v["examples"][0]["thai"] for v in script["vowels"] if v["examples"]]
    for cls in ("mid", "high"):
        words = [w["thai"] for w in rhymes[cls]["words"]]
        out += [*words, " ".join(words)]
    held = json.loads((CONTENT / "audio-held.json").read_text(encoding="utf-8")) if (CONTENT / "audio-held.json").exists() else {}
    return [t for t in dict.fromkeys(out) if t not in held]


def pending_letter_items(manifest: dict[str, str]) -> list[str]:
    """Letter items with no accepted recording yet. An accepted one may come
    from another voice or text than the default (ฝอ in Pa Noi's voice, ผี cut
    from the rhyme, chosen by audio_retry.py because the default failed the
    tone check); planning by default file name would re-record it in the
    failing voice and point the manifest back at that."""
    return [t for t in letter_items() if t not in manifest]


def main(argv: list[str]) -> int:
    env = {**load_env(), **{k: v for k, v in os.environ.items() if k.startswith(("ELEVENLABS_", "AUDIO_"))}}
    key = env.get("ELEVENLABS_API_KEY")
    if argv[:1] == ["spoken"]:
        model = env.get("ELEVENLABS_MODEL_ID")
        if not key or not model:
            print("ELEVENLABS_API_KEY and ELEVENLABS_MODEL_ID are needed in pipeline/.env")
            return 2
        try:
            r = generate_spoken(model, lambda t, v, m: synthesize_elevenlabs(t, v, m, key),
                                cap=int(env.get("AUDIO_MONTHLY_CAP", DEFAULT_CAP)), go="--go" in argv)
        except BudgetExceeded as e:
            print(f"refused: {e}")
            return 1
        print(r if "--go" in argv else f"dry run: {r}; re-run with --go to generate")
        return 0
    if argv[:1] == ["letters"]:
        voice, model = env.get("ELEVENLABS_VOICE_ID"), env.get("ELEVENLABS_MODEL_ID")
        if not key or not voice or not model:
            print("ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID and ELEVENLABS_MODEL_ID are needed in pipeline/.env")
            return 2
        items = pending_letter_items(json.loads(MANIFEST.read_text(encoding="utf-8")))
        cap = int(env.get("AUDIO_MONTHLY_CAP", DEFAULT_CAP))
        month = datetime.now(timezone.utc).strftime("%Y-%m")
        todo = plan(items, voice, model)
        print(f"{len(items)} letter items, {len(todo)} to generate: {sum(len(t) for t, _ in todo)} characters. "
              f"{month}: {month_spent(month)} of {cap} spent.")
        if "--go" not in argv:
            print("dry run; nothing spent. Re-run with --go to generate.")
            return 0
        try:
            r = generate(items, voice, model, lambda t, v, m: synthesize_elevenlabs(t, v, m, key), cap=cap)
        except BudgetExceeded as e:
            print(f"refused: {e}")
            return 1
        print(f"generated {r['generated']} ({r['chars']} characters), {r['cached']} cached; {month} total {r['month_total']} of {cap}")
        return 0
    if argv[:1] == ["models"]:
        if not key:
            print("ELEVENLABS_API_KEY missing from pipeline/.env")
            return 2
        print("\n".join(thai_models(key)) or "no model lists Thai")
        return 0
    voice, model = env.get("ELEVENLABS_VOICE_ID"), env.get("ELEVENLABS_MODEL_ID")
    missing = [k for k, v in (("ELEVENLABS_API_KEY", key), ("ELEVENLABS_VOICE_ID", voice), ("ELEVENLABS_MODEL_ID", model)) if not v]
    held = json.loads((CONTENT / "audio-held.json").read_text(encoding="utf-8")) if (CONTENT / "audio-held.json").exists() else {}
    # A held word measured with the wrong tone; audio_retry.py decides it, never this batch.
    # Nor does it touch a word that already has an accepted recording: one chosen by
    # audio_retry.py in another voice (ตั๋ว, Malee) would otherwise be re-recorded in the
    # default voice, which failed the tone check, and the manifest pointed back at it.
    # That happened on 2026-12-08, caught by tests/test_audio_tones.py.
    manifest_now = json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else {}
    words = [w["thai"] for w in json.loads((CONTENT / "words.enriched.json").read_text(encoding="utf-8"))
             if w["thai"] not in held and not (w["thai"] in manifest_now and (OUT / manifest_now[w["thai"]]).exists())]
    cap = int(env.get("AUDIO_MONTHLY_CAP", DEFAULT_CAP))
    month = datetime.now(timezone.utc).strftime("%Y-%m")
    if voice and model:
        todo = plan(words, voice, model)
        print(f"{len(words)} words, {len(words) - len(todo)} cached, {len(todo)} to generate: "
              f"{sum(len(w) for w, _ in todo)} characters. {month}: {month_spent(month)} of {cap} spent.")
    if missing:
        print("missing from pipeline/.env: " + ", ".join(missing))
        return 2
    if "--go" not in argv:
        print("dry run; nothing spent. Re-run with --go to generate.")
        return 0
    try:
        r = generate(words, voice, model, lambda t, v, m: synthesize_elevenlabs(t, v, m, key), cap=cap)
    except BudgetExceeded as e:
        print(f"refused: {e}")
        return 1
    print(f"generated {r['generated']} ({r['chars']} characters), {r['cached']} cached; {month} total {r['month_total']} of {cap}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
