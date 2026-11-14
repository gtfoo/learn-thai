"""Thai word → Paiboon+ and per-syllable tone, length, live/dead and class.

Order of authority:
  1. content/pronunciation-overrides.json — the owner's verdict, as IPA.
  2. thaig2p-v2.0 (g2p.py) — the model.
PyThaiNLP's rule-based detector is never an authority. It is a cross-check
that decides whether a model result goes to the owner for review.

What the cross-check looks at, and why only these. Measured 2026-11-11 on
117 words with known answers: the 30-word fixture plus the 100-word seed
draft. The first design compared rule-based tone and vowel length per
syllable. It sent 37 of 100 words to review, 31 of them false: PyThaiNLP's
syllable_length calls ไ/ใ/ำ and short closed syllables "long", and its tone
follows the wrong length. Its tone check caught zero real errors in 130
words. A review queue that is mostly noise trains its reader to approve
everything, so both were dropped. What remains, each one earning its place:

  - syllable count vs the rule splitter: caught ประเทศ, สบาย, คุณ,
    เมื่อไหร่, เท่าไหร่. Costs a false alarm on hidden-vowel words (ตลาด,
    ถนน, สวัสดี…), where the rules undercount. Accepted: 8 of 117.
  - every consonant the model outputs must come from a letter in the word:
    caught ใช่ read as "dâi" and the "-sǎa" garbage in เมื่อไหร่.
  - a syllable written with า (not as part of เ-า / เ-าะ) must be long:
    caught ข้าว's casual shortening.
  - no tone at all: the converter refuses it (เอา, จะ), and enrich.py routes
    the refusal to review.

What it CANNOT catch is a word spoken with a different tone from its
spelling (เขา, ฉัน, ไหม). The model reads the spelling. SPOKEN_TONE_WORDS
below forces the known ones into review.
"""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from pathlib import Path

from paiboon import Syllable, syllables

ROOT = Path(__file__).resolve().parent.parent
OVERRIDES = ROOT / "content" / "pronunciation-overrides.json"

MID = set("กจฎฏดตบปอ")
HIGH = set("ขฃฉฐถผฝศษสห")
THAI_CONSONANTS = {chr(c) for c in range(0x0E01, 0x0E2F)}
# Spelled one way, spoken another, and invisible to both the model and the
# rules. Any of these without an override goes to review.
SPOKEN_TONE_WORDS = {"เขา", "ฉัน", "ไหม", "ดิฉัน"}

# Which model consonants each Thai letter can produce, as onset or coda.
_SOUNDS: dict[str, set[str]] = {}
for _letters, _snd in [
    ("ก", "k"), ("ขฃคฅฆ", "kh"), ("ง", "ŋ"), ("จ", "t͡ɕ"), ("ฉชฌ", "t͡ɕh"), ("ซศษส", "s"),
    ("ญย", "j"), ("ฎด", "d"), ("ฏต", "t"), ("ฐฑฒถทธ", "th"), ("ณน", "n"), ("บ", "b"), ("ป", "p"),
    ("ผพภ", "ph"), ("ฝฟ", "f"), ("ม", "m"), ("ร", "r"), ("ลฬ", "l"), ("ว", "w"), ("หฮ", "h"), ("อ", "ʔ"),
]:
    for _c in _letters:
        _SOUNDS.setdefault(_c, set()).add(_snd)
# Codas, which sound different from the same letter as an onset.
_CODA_FROM = {
    "k̚": "กขคฆ", "t̚": "จชซฌฎฏฐฑฒดตถทธศษส", "p̚": "บปพฟภ",  # ฌ added 2026-11-14: Wikipedia's table caught it missing
    "n": "ณนญรลฬ",  # ร ล ญ ฬ end a syllable as n (อาหาร, ผลไม้)
    "m": "มำ",      # ำ is a vowel with an m in it (ทำ, น้ำ)
}
TONE_START = ("˧", "˨", "˥", "˦", "˩")
VOWEL_START = set("aeiouɛɔəɯɤ")


def foreign_consonants(thai: str, ipa: str) -> list[str]:
    """Model consonants that no letter in the word can produce."""
    allowed = {"ʔ", "j", "w"} | {s for c in thai for s in _SOUNDS.get(c, ())}
    if "ทร" in thai:
        allowed.add("s")  # ทราย, ทราบ
    allowed |= {coda for coda, letters in _CODA_FROM.items() if any(c in thai for c in letters)}
    return [t for t in ipa.replace(".", " ").split() if t[:1] not in VOWEL_START and not t.startswith(TONE_START) and t not in allowed]


def _written_long_aa(thai_syllable: str) -> bool:
    # า spells long aa, except inside เ-า and เ-าะ, which are short (เข้า, เพราะ).
    return "า" in thai_syllable and not thai_syllable.startswith("เ")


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
    vowel_has_glide = any(p[:1] in "aeiouɛɔəɯɤ" and p[-1:] in "jw" for p in phones)
    last_is_vowel = phones and phones[-1][:1] in "aeiouɛɔəɯɤ"
    if last_is_vowel and not vowel_has_glide:
        return syl.long  # an open syllable is live only with a long vowel
    return True


def _rule_syllables(thai: str) -> list[str]:
    from pythainlp.tokenize import syllable_tokenize

    return syllable_tokenize(thai, engine="dict")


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
        thai_syl = rule[i] if aligned else None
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
            review.append(f"syllable count: model {len(sylls)}, rules {len(rule)} ({'|'.join(rule)})")
        foreign = foreign_consonants(thai, ipa)
        if foreign:
            review.append(f"model consonant(s) {foreign} come from no letter in the word")
        if aligned:
            for i, (s, rs) in enumerate(zip(sylls, rule)):
                if _written_long_aa(rs) and not s.long:
                    review.append(f"syllable {i + 1} {rs}: written า but model short vowel")
        if thai in SPOKEN_TONE_WORDS:
            review.append("spoken tone differs from spelling; needs an override")

    return Pronunciation(thai, "-".join(s.paiboon for s in sylls), out, source, ipa, review)


def as_dict(p: Pronunciation) -> dict:
    return asdict(p)
