"""content/batches/*.json → content/sentences.json + content/sentences-rejected.json

    pipeline/.venv/bin/python pipeline/validate.py

A batch is a list of {"thai", "english", "speaker"} written by Claude Code.
The validator is the gate between generated text and the learner, and the
rule it exists for is this: **every token of a sentence must be a word in
content/words.enriched.json.** Romanisation is then never generated for a
sentence. It is assembled from words already verified against Wiktionary.
A sentence that needs a new word must wait until that word has gone through
enrich.py.

Rejected, with the reason recorded:
  - a token that is not in the word list (segmented against our own list,
    never the default dictionary, which merges compounds and would hide an
    unknown word inside a known-looking token);
  - a particle or pronoun that contradicts the speaker's gender;
  - คะ in a statement, or ค่ะ in a question (a female question takes คะ);
  - fewer than 3 or more than 8 tokens;
  - an unknown speaker, an empty English side, or a duplicate.

What it cannot check is whether a Thai person would say the sentence. That
needs a Thai speaker, and is the build plan's "review a sample every ~200
sentences" guard.

Exit status 1 when anything is rejected, so a run cannot pass for clean.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"

MALE_ONLY = {"ผม", "ครับ"}
FEMALE_ONLY = {"ฉัน", "ค่ะ", "คะ"}
# กี่ (how many) joined with batch 3: "ตอนนี้กี่โมงคะ" was refused as a statement with คะ.
QUESTION_WORDS = {"ไหม", "อะไร", "ใคร", "ที่ไหน", "เมื่อไหร่", "ทำไม", "ยังไง", "เท่าไหร่", "กี่"}
MIN_TOKENS, MAX_TOKENS = 3, 8


def segment(thai: str, vocabulary: set[str]) -> list[str]:
    from pythainlp.tokenize import word_tokenize
    from pythainlp.util import dict_trie

    return [t for t in word_tokenize(thai, custom_dict=dict_trie(vocabulary), engine="newmm", keep_whitespace=False) if t.strip()]


def check(s: dict, words: dict[str, dict], cast: dict[str, dict]) -> tuple[list[str], list[str]]:
    """(tokens, reasons). No reasons means the sentence is accepted."""
    reasons: list[str] = []
    thai = s.get("thai", "").strip()
    speaker = cast.get(s.get("speaker", ""))
    if not speaker:
        reasons.append(f"unknown speaker {s.get('speaker')!r}")
    if not s.get("english", "").strip():
        reasons.append("no English")
    tokens = segment(thai, set(words))
    unknown = [t for t in tokens if t not in words]
    if unknown:
        reasons.append(f"not in the word list: {', '.join(unknown)}")
    if not MIN_TOKENS <= len(tokens) <= MAX_TOKENS:
        reasons.append(f"{len(tokens)} tokens; must be {MIN_TOKENS}-{MAX_TOKENS}")
    if speaker:
        wrong = (MALE_ONLY if speaker["gender"] == "female" else FEMALE_ONLY) & set(tokens)
        if wrong:
            reasons.append(f"{speaker['english']} is {speaker['gender']} but says {', '.join(sorted(wrong))}")
    is_question = bool(QUESTION_WORDS & set(tokens))
    if "คะ" in tokens and not is_question:
        reasons.append("คะ is for questions; a statement takes ค่ะ")
    if "ค่ะ" in tokens and is_question:
        reasons.append("a question takes คะ, not ค่ะ")
    return tokens, reasons


def validate(batches: dict[str, list[dict]], words: dict[str, dict], cast: dict[str, dict]) -> tuple[list[dict], list[dict]]:
    accepted, rejected, seen = [], [], set()
    for batch, sentences in sorted(batches.items()):
        for s in sentences:
            tokens, reasons = check(s, words, cast)
            thai = s.get("thai", "").strip()
            if thai in seen:
                reasons.append("duplicate")
            seen.add(thai)
            if reasons:
                rejected.append({**s, "batch": batch, "tokens": tokens, "reasons": reasons})
                continue
            accepted.append({
                "thai": thai,
                "english": s["english"].strip(),
                "speaker": s["speaker"],
                "tokens": tokens,
                "paiboon": " ".join(words[t]["paiboon"] for t in tokens),
                "words": list(dict.fromkeys(tokens)),
                "batch": batch,
            })
    return accepted, rejected


def main() -> int:
    words = {w["thai"]: w for w in json.loads((CONTENT / "words.enriched.json").read_text(encoding="utf-8"))}
    cast = {c["id"]: c for c in json.loads((CONTENT / "characters.json").read_text(encoding="utf-8"))["characters"]}
    batches = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted((CONTENT / "batches").glob("*.json"))}
    accepted, rejected = validate(batches, words, cast)
    (CONTENT / "sentences.json").write_text(json.dumps(accepted, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (CONTENT / "sentences-rejected.json").write_text(json.dumps(rejected, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(accepted)} accepted, {len(rejected)} rejected, from {len(batches)} batch(es)")
    for r in rejected:
        print(f"  reject {r['thai']} ({r.get('speaker')}): {'; '.join(r['reasons'])}")
    return 1 if rejected else 0


if __name__ == "__main__":
    sys.exit(main())
