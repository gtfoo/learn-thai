"""The two class rhymes Thai children learn, checked before the app shows them.

    pipeline/.venv/bin/python pipeline/mnemonics.py     # writes content/mnemonics.json

Thai shown in the app is verified (AGENTS.md), and these rhymes are not
sentences, so validate.py (every token a seed word) cannot pass them. They are
checked here instead, on the two things that make a rhyme right:

  1. Every word is a real Thai word: it has a Paiboon row on Wiktionary, and
     that row is the romanisation shown. Where a word is also one of our
     seed words, our verified romanisation must be among Wiktionary's.
  2. The rhyme teaches its class: each word's first consonant is a letter of
     that class in content/script.json, no letter twice. The class letters
     it does NOT cover are written out beside it, never left implied.

The English line is a gloss for the learner, not a translation the app relies on.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import wiktionary  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
OUT = CONTENT / "mnemonics.json"

RHYMES = {
    "mid": {"words": ["ไก่", "จิก", "เด็ก", "ตาย", "บน", "ปาก", "โอ่ง"],
            "english": "The chicken pecked the child dead on the rim of the jar."},
    "high": {"words": ["ผี", "ฝาก", "ถุง", "ข้าว", "สาร", "ให้", "ฉัน"],
             "english": "The ghost left a bag of rice with me."},
}


class RhymeError(ValueError):
    pass


def initial(word: str, letters: set[str]) -> str:
    """The first consonant as written: leading vowels (เ แ โ ใ ไ) come before it."""
    for ch in word:
        if ch in letters:
            return ch
    raise RhymeError(f"{word}: no consonant")


def first_paiboon(rows: list[str]) -> str:
    for r in rows:
        for v in r.replace("(", " ").replace(")", " ").replace(",", " ").split():
            if not v.endswith("-") and any(c.isalpha() for c in v):
                return v
    raise RhymeError("no standalone Paiboon form")


def check(cls: str, words: list[str], consonants: list[dict], rows: dict[str, list[str]], seed: dict[str, str]) -> dict:
    letters = {c["letter"] for c in consonants}
    of_class = [c["letter"] for c in consonants if c["class"] == cls]
    inits = [initial(w, letters) for w in words]
    wrong = [f"{w} ({i})" for w, i in zip(words, inits) if i not in of_class]
    if wrong:
        raise RhymeError(f"{cls}: not {cls} class: {', '.join(wrong)}")
    if len(set(inits)) != len(inits):
        raise RhymeError(f"{cls}: a letter is used twice")
    out = []
    for w in words:
        if not rows.get(w):
            raise RhymeError(f"{w}: no Paiboon row on Wiktionary")
        if w in seed and not wiktionary.agrees(seed[w], rows[w]):
            raise RhymeError(f"{w}: our {seed[w]} is not among Wiktionary's {rows[w]}")
        out.append({"thai": w, "paiboon": seed.get(w) or first_paiboon(rows[w])})
    return {"words": out, "covers": inits, "rest": [l for l in of_class if l not in inits]}


def build(fetch=None) -> dict:
    script = json.loads((CONTENT / "script.json").read_text(encoding="utf-8"))
    seed = {w["thai"]: w["paiboon"] for w in json.loads((CONTENT / "words.enriched.json").read_text(encoding="utf-8"))}
    every = [w for r in RHYMES.values() for w in r["words"]]
    rows = wiktionary.lookup(every, **({"fetch": fetch} if fetch else {}))
    doc = {"_about": "Class rhymes, checked by pipeline/mnemonics.py: real words (Wiktionary Paiboon, CC BY-SA 4.0) "
                     "whose first consonants are letters of the class (content/script.json)."}
    for cls, r in RHYMES.items():
        doc[cls] = {**check(cls, r["words"], script["consonants"], rows, seed), "english": r["english"]}
    return doc


def main() -> int:
    try:
        doc = build()
    except RhymeError as e:
        print(f"refused: {e}")
        return 1
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for cls in RHYMES:
        print(cls, " ".join(f"{w['thai']} {w['paiboon']}" for w in doc[cls]["words"]), "| rest:", " ".join(doc[cls]["rest"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
