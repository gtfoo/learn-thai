"""content/dialogues/source.json -> content/dialogues.json

    pipeline/.venv/bin/python pipeline/dialogues.py

One short conversation per word unit, unlocked when the unit is done (owner
chose "dialogues per unit", 2026-12-08; the build plan's unit rewards).

Every line goes through validate.py's own check: each token a word in the
verified word list, particles and pronouns matching the speaker, ค่ะ and คะ
used right. The one difference is length: a dialogue may say "สวัสดีค่ะ" or
"ทำไมคะ" (two tokens), which a stand-alone review sentence may not. A line's
romanisation is assembled from verified words, never generated.

The questions are English, about the story; each answer must be one of its
options, and options must not repeat. Exit 1 if anything is rejected.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import validate as V  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
SOURCE = CONTENT / "dialogues" / "source.json"
OUT = CONTENT / "dialogues.json"
MIN_TOKENS = 2


def build(source: list[dict], words: dict, cast: dict) -> tuple[list[dict], list[str]]:
    out, problems = [], []
    units = set()
    for d in source:
        if d["unit"] in units:
            problems.append(f"{d['unit']}: two dialogues")
        units.add(d["unit"])
        lines = []
        for ln in d["lines"]:
            tokens, reasons = V.check(ln, words, cast)
            reasons = [r for r in reasons if not (r.endswith(f"must be {V.MIN_TOKENS}-{V.MAX_TOKENS}") and MIN_TOKENS <= len(tokens) <= V.MAX_TOKENS)]
            if reasons:
                problems.append(f"{d['unit']} {ln['thai']}: {'; '.join(reasons)}")
                continue
            lines.append({**ln, "tokens": tokens, "paiboon": " ".join(words[t]["paiboon"] for t in tokens)})
        for q in d["questions"]:
            if q["answer"] not in q["options"] or len(set(q["options"])) != len(q["options"]) or not 3 <= len(q["options"]) <= 4:
                problems.append(f"{d['unit']} question {q['q']!r}: answer not among distinct options")
        out.append({"unit": d["unit"], "title": d["title"], "lines": lines, "questions": d["questions"],
                    "words": list(dict.fromkeys(t for ln in lines for t in ln["tokens"]))})
    return out, problems


def main() -> int:
    words = {w["thai"]: w for w in json.loads((CONTENT / "words.enriched.json").read_text(encoding="utf-8"))}
    cast = {c["id"]: c for c in json.loads((CONTENT / "characters.json").read_text(encoding="utf-8"))["characters"]}
    out, problems = build(json.loads(SOURCE.read_text(encoding="utf-8")), words, cast)
    if problems:
        print("\n".join(f"reject {p}" for p in problems))
        return 1
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(out)} dialogues, {sum(len(d['lines']) for d in out)} lines, all verified")
    return 0


if __name__ == "__main__":
    sys.exit(main())
