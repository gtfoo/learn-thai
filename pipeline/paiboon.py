"""IPA from thaig2p-v2.0 → Paiboon+ romanisation.

Input shape (from g2p.py): phones separated by spaces, syllables by ".", each
syllable ending in Chao tone letters. Example: "s a ˨˩ . w a t̚ ˨˩ . d iː ˧"
→ "sà-wàt-dii".

Strict by design: an unknown phone or tone raises rather than passing through,
so a model update that changes its output alphabet fails a test instead of
silently printing IPA into a flashcard.
"""
from __future__ import annotations

import unicodedata
from dataclasses import dataclass

TONES = {"˧": "mid", "˨˩": "low", "˥˩": "falling", "˦˥": "high", "˩˩˦": "rising"}
# Combining marks Paiboon+ uses, placed on the syllable's first vowel letter.
TONE_MARK = {"mid": "", "low": "̀", "falling": "̂", "high": "́", "rising": "̌"}

ONSET = {
    "k": "g", "kh": "k", "ŋ": "ng", "t͡ɕ": "j", "t͡ɕh": "ch", "s": "s", "d": "d",
    "t": "dt", "th": "t", "n": "n", "b": "b", "p": "bp", "ph": "p", "f": "f",
    "m": "m", "j": "y", "r": "r", "l": "l", "w": "w", "h": "h", "ʔ": "",
}
CODA = {"k̚": "k", "t̚": "t", "p̚": "p", "n": "n", "m": "m", "ŋ": "ng", "j": "i", "w": "o"}
VOWEL = {
    "a": "a", "aː": "aa", "i": "i", "iː": "ii", "ɯ": "ʉ", "ɯː": "ʉʉ", "u": "u", "uː": "uu",
    "e": "e", "eː": "ee", "ɛ": "ɛ", "ɛː": "ɛɛ", "o": "o", "oː": "oo", "ɔ": "ɔ", "ɔː": "ɔɔ",
    "ə": "ə", "əː": "əə", "ia": "ia", "iːa": "ia", "ɯa": "ʉa", "ɯːa": "ʉa", "ua": "ua", "uːa": "ua",
    # Seen first in the 100-word seed list, 2026-11-11: diphthongs written with
    # U+032F (non-syllabic), and ɤ for the vowel of เงิน, which Paiboon+ writes ə.
    "ia̯": "ia", "ɯa̯": "ʉa", "ua̯": "ua", "ɤ": "ə", "ɤː": "əə",
}
DIPHTHONGS = {"ia", "ɯa", "ua", "iːa", "ɯːa", "uːa", "ia̯", "ɯa̯", "ua̯"}
VOWEL_START = set("aeiouɛɔəɯɤ")


@dataclass(frozen=True)
class Syllable:
    paiboon: str
    tone: str
    long: bool


def _vowel(token: str) -> tuple[str, str | None, bool]:
    """Split a vowel token into (paiboon vowel, glide coda, is_long).

    The model writes a vowel and its glide as one token ("aːj", "aw", "ɔj"),
    and a dead short vowel with a glottal stop ("aʔ"), which Paiboon+ omits.
    """
    t = token.removesuffix("ʔ")
    glide = None
    if t[-1:] in ("j", "w") and t[:-1] in VOWEL:
        t, glide = t[:-1], t[-1]
    if t not in VOWEL:
        raise ValueError(f"unknown vowel {token!r}")
    v = VOWEL[t]
    long = "ː" in t or t in DIPHTHONGS
    if t in DIPHTHONGS and glide is None:
        # Paiboon+ doubles the first letter of a long diphthong (เพื่อน pʉ̂ʉan,
        # เขียน kǐian, ตัว dtuua) but not before an i glide (ช่วย chûai, สวย
        # sǔai). Checked against Wiktionary's Paiboon rows, 2026-11-12.
        v = {"ia": "iia", "ʉa": "ʉʉa", "ua": "uua"}[v]
    if glide == "j":
        return v, "i", long
    if glide == "w":
        # Paiboon+: -iu after i (หิว hǐu), -o elsewhere (เขา kǎo, ขาว kǎao, แมว mɛɛo),
        # including after ia: เขียว kǐao, เที่ยว tîao. The first version wrote
        # "iau"; Wiktionary's Paiboon rows caught it on 2026-11-14.
        return v, ("u" if v in ("i", "ii") else "o"), long
    return v, None, long


def _syllable(tokens: list[str]) -> Syllable:
    tone_tok, phones = tokens[-1], tokens[:-1]
    if tone_tok not in TONES:
        raise ValueError(f"unknown tone {tone_tok!r} in {tokens}")
    tone = TONES[tone_tok]
    onset, vowel, coda, long = "", "", "", False
    seen_vowel = False
    for p in phones:
        base = p.removesuffix("ʔ").rstrip("jw") or p
        is_vowel = p.removesuffix("ʔ") in VOWEL or base in VOWEL or p[:1] in VOWEL_START
        if not seen_vowel and not is_vowel:
            if p not in ONSET:
                raise ValueError(f"unknown onset {p!r} in {tokens}")
            onset += ONSET[p]
        elif not seen_vowel:
            vowel, glide, long = _vowel(p)
            coda = glide or ""
            seen_vowel = True
        else:
            if p not in CODA:
                raise ValueError(f"unknown coda {p!r} in {tokens}")
            # A w glide written as its own token follows the same rule as an
            # attached one: -u after i (หิว hǐu), -o elsewhere.
            if not coda and p in ("j", "w") and vowel in ("iia", "ʉʉa", "uua"):
                # A glide written as its own token ("ia w") closes the diphthong
                # exactly as an attached one does ("iaw"): no doubling (เขียว kǐao).
                vowel = vowel[1:]
            coda += "u" if p == "w" and vowel in ("i", "ii") else CODA[p]
    if not seen_vowel:
        raise ValueError(f"no vowel in {tokens}")
    mark = TONE_MARK[tone]
    marked = vowel[0] + mark + vowel[1:] if mark else vowel
    return Syllable(unicodedata.normalize("NFC", onset + marked + coda), tone, long)


def syllables(ipa: str) -> list[Syllable]:
    groups = [g.split() for g in ipa.split(".")]
    # The model sometimes ends with a stray " ." (น้ำ → "n aː m ˦˥ ."); empty groups are not syllables.
    return [_syllable(g) for g in groups if g]


def paiboon(ipa: str) -> str:
    return "-".join(s.paiboon for s in syllables(ipa))
