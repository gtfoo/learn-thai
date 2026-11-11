"""Thai word → Paiboon+ and per-syllable tone, length, live/dead and class.

Order of authority:
  1. content/pronunciation-overrides.json — the owner's verdict, as IPA.
  2. thaig2p-v2.0 (g2p.py) — the model.
PyThaiNLP's rule-based detector is never an authority. It is a cross-check
that decides whether a model result goes to the owner for review.

What the cross-check can and cannot see (measured on the 30-word fixture,
2026-11-11): the rule-based splitter merges hidden-vowel words into one
syllable (ตลาด, ถนน, สบาย…), so it only compares syllable by syllable when
both sides agree on the count. A count mismatch is itself sent to review. Its
vowel length caught both of the model's casual shortenings (ข้าว, ได้). It
CANNOT catch a word spoken with a different tone from its spelling (เขา,
ฉัน, ไหม): it reads the spelling, as the model does, so both agree and both
are wrong. Those need an override, and SPOKEN_TONE_WORDS below lists the
common ones so a new one is flagged instead of trusted.
"""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from pathlib import Path

from paiboon import Syllable, syllables

ROOT = Path(__file__).resolve().parent.parent
OVERRIDES = ROOT / "content" / "pronunciation-overrides.json"

RULE_TONE = {"l": "low", "m": "mid", "h": "high", "r": "rising", "f": "falling"}
MID = set("กจฎฏดตบปอ")
HIGH = set("ขฃฉฐถผฝศษสห")
THAI_CONSONANTS = {chr(c) for c in range(0x0E01, 0x0E2F)}
# Spelled one way, spoken another, and invisible to both the model and the
# rules. Any of these without an override goes to review.
SPOKEN_TONE_WORDS = {"เขา", "ฉัน", "ไหม", "ดิฉัน"}


@dataclass
class Pronunciation:
    thai: str
    paiboon: str
    syllables: list[dict]
    source: str  # "override" | "model"
    ipa: str
    review: list[str] = field(default_factory=list)


def load_overrides(path: Path = OVERRIDES) -> dict[str, str]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return {k: v["ipa"] for k, v in data.items() if not k.startswith("_")}


def consonant_class(thai_syllable: str) -> str | None:
    for ch in thai_syllable:
        if ch in THAI_CONSONANTS:
            return "mid" if ch in MID else "high" if ch in HIGH else "low"
    return None


def _live(ipa_syllable: str, syl: Syllable) -> bool:
    phones = ipa_syllable.split()[:-1]
    if phones and phones[-1] in ("k̚", "t̚", "p̚"):
        return False
    vowel_has_glide = any(p[:1] in "aeiouɛɔəɯ" and p[-1:] in "jw" for p in phones)
    last_is_vowel = phones and phones[-1][:1] in "aeiouɛɔəɯ"
    if last_is_vowel and not vowel_has_glide:
        return syl.long  # an open syllable is live only with a long vowel
    return True


def _rule_syllables(thai: str) -> list[tuple[str, str, str]]:
    from pythainlp.tokenize import syllable_tokenize
    from pythainlp.util import syllable_length, tone_detector

    return [(s, RULE_TONE.get(tone_detector(s), ""), syllable_length(s)) for s in syllable_tokenize(thai, engine="dict")]


def pronounce(thai: str, overrides: dict[str, str] | None = None, model=None) -> Pronunciation:
    overrides = load_overrides() if overrides is None else overrides
    if thai in overrides:
        ipa, source = overrides[thai], "override"
    else:
        if model is None:
            from g2p import g2p as model
        ipa, source = model(thai), "model"

    ipa_groups = [g.strip() for g in ipa.split(".") if g.strip()]
    sylls = syllables(ipa)
    rule = _rule_syllables(thai)
    aligned = len(rule) == len(sylls)
    review: list[str] = []

    out = []
    for i, (g, s) in enumerate(zip(ipa_groups, sylls)):
        thai_syl = rule[i][0] if aligned else None
        out.append({
            "thai": thai_syl,
            "paiboon": s.paiboon,
            "tone": s.tone,
            "long": s.long,
            "live": _live(g, s),
            "consonantClass": consonant_class(thai_syl) if thai_syl else None,
        })

    if source == "model":
        if not aligned:
            review.append(f"syllable count: model {len(sylls)}, rules {len(rule)} ({'|'.join(r[0] for r in rule)})")
        else:
            for i, (s, (rs, rtone, rlen)) in enumerate(zip(sylls, rule)):
                if rtone and rtone != s.tone:
                    review.append(f"syllable {i + 1} {rs}: model tone {s.tone}, rules {rtone}")
                if rlen in ("long", "short") and (rlen == "long") != s.long:
                    review.append(f"syllable {i + 1} {rs}: model {'long' if s.long else 'short'} vowel, rules {rlen}")
        if thai in SPOKEN_TONE_WORDS:
            review.append("spoken tone differs from spelling; needs an override")

    return Pronunciation(thai, "-".join(s.paiboon for s in sylls), out, source, ipa, review)


def as_dict(p: Pronunciation) -> dict:
    return asdict(p)
