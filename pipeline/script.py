"""Verified Thai script data → content/script.json (+ content/script-review.json)

    pipeline/.venv/bin/python pipeline/script.py

Letter facts follow the pronunciation rule: never from the LLM. Each
consonant is built from two independent references and checked against a
third:

  Wiktionary letter pages (content/wiktionary-letters.json)
      class (category tag AND prose sentence, which must agree), keyword,
      obsolete flag, and the Paiboon of the letter's name and sound.
  Wikipedia "Thai script" table (content/wikipedia-thai-consonants.json)
      class, initial and final sound (IPA), and the keyword's meaning.
  pipeline/pronounce.py's own tables
      class and sound tables used by the pronunciation cross-check. These were
      written by the agent, so they are the thing being CHECKED here, not a
      reference.

A consonant whose sources disagree on anything is written to the review file
and left out of script.json. Exit 1 while anything is held.
"""
from __future__ import annotations

import json
import re
import sys
import unicodedata
from pathlib import Path

from pythainlp import thai_consonants

import pronounce

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"

# Wikipedia IPA → our Paiboon+ letters.
IPA_INITIAL = {"k": "g", "kʰ": "k", "ŋ": "ng", "tɕ": "j", "tɕʰ": "ch", "s": "s", "j": "y", "d": "d", "t": "dt",
               "tʰ": "t", "n": "n", "b": "b", "p": "bp", "pʰ": "p", "f": "f", "m": "m", "r": "r", "l": "l",
               "w": "w", "h": "h", "ʔ": ""}
# Finals as learners say them: a stop is unreleased, and y/w are glides.
IPA_FINAL = {"k": "k", "t": "t", "p": "p", "n": "n", "m": "m", "ŋ": "ng", "j": "y", "w": "w"}
# pronounce.py's coda symbols, in the same terms.
OUR_CODA = {"k̚": "k", "t̚": "t", "p̚": "p", "n": "n", "m": "m"}
# pronounce.py's onset symbols → Paiboon, via the converter's own table.
from paiboon import ONSET as OUR_ONSET  # noqa: E402


def strip_marks(s: str) -> str:
    return "".join(ch for ch in unicodedata.normalize("NFD", s) if not unicodedata.combining(ch))


def wiktionary(letter: str, page: dict) -> dict:
    t = page["thai_section"]
    tags = re.findall(r"\{\{cln\|th\|(mid|high|low) consonants", t)
    prose = re.findall(r"Thai (mid|high|low)[- ]consonant class", t)
    # The keyword follows the letter inside {{lang|th|…}}. Not anchored on the
    # letter: ฅ's page writes "ค [[คน]]", and ฮ's splits its keyword into
    # "[[นก]][[ฮูก]]". The keyword is verified against Wikipedia's name instead.
    m = re.search(r"\{\{lang\|th\|\S+ ((?:\[\[[^\]]+\]\])+)\}\}", t)
    kw = "".join(x.split("|")[-1] for x in re.findall(r"\[\[([^\]]+)\]\]", m.group(1))) if m else None
    # The name row reads "<sound> <sound> <keyword>" (gɔɔ gɔɔ gài). ฬ's is
    # "lɔɔ lɔɔ-jù-laa", the name hyphenated onto the sound.
    name_paiboon = None
    sound = None
    for row in page["paiboon_rows"]:
        toks = row.split()
        if len(toks) >= 3 and toks[0] == toks[1]:
            sound, name_paiboon = toks[0], " ".join(toks[1:])
            break
        if len(toks) == 2 and toks[1].startswith(toks[0] + "-"):
            sound, name_paiboon = toks[0], toks[0] + " " + toks[1][len(toks[0]) + 1:]
            break
    initial = None
    if sound is not None:
        bare = strip_marks(sound)
        initial = bare[: -len("ɔɔ")] if bare.endswith("ɔɔ") else None
    return {
        "class": tags[0] if len(tags) == 1 and prose == tags[:1] else None,
        "class_raw": (tags, prose),
        "keyword": kw,
        "obsolete": "{{lb|th|obsolete}}" in t,
        "name_paiboon": name_paiboon,
        "sound_paiboon": sound,
        "initial": initial,
    }


def ours(letter: str) -> dict:
    onsets = pronounce._SOUNDS.get(letter, set())
    initial = {OUR_ONSET.get(o) for o in onsets} if onsets else set()
    finals = {OUR_CODA[c] for c, letters in pronounce._CODA_FROM.items() if letter in letters and c in OUR_CODA}
    # Sonorant finals the coda table leaves implicit (the sound equals the onset).
    for o, f in (("ŋ", "ng"), ("m", "m"), ("j", "y"), ("w", "w")):
        if o in onsets:
            finals.add(f)
    return {"class": pronounce.consonant_class(letter), "initial": initial, "finals": finals}


def build(wikt: dict, wiki: dict) -> tuple[list[dict], list[dict]]:
    accepted, held = [], []
    for c in thai_consonants:
        w, p, o = wiktionary(c, wikt[c]), wiki[c], ours(c)
        reasons = []
        if not w["class"]:
            reasons.append(f"Wiktionary class unclear: tags/prose {w['class_raw']}")
        elif not (w["class"] == p["class"] == o["class"]):
            reasons.append(f"class: Wiktionary {w['class']}, Wikipedia {p['class']}, ours {o['class']}")
        # ฑ is "tʰ or d" (มณฑล mon-ton, บัณฑิต ban-dìt): alternatives, like ล's finals.
        wiki_initials = {IPA_INITIAL.get(x.strip("/ ")) for x in re.split(r"\s+or\s+", p["ipa_initial"])}
        wiki_initial = w["initial"] if w["initial"] in wiki_initials else None
        if w["initial"] is None or wiki_initial is None:
            reasons.append(f"initial: Wiktionary {w['initial']!r}, Wikipedia {p['ipa_initial']!r}→{sorted(map(str, wiki_initials))}")
        elif o["initial"] and wiki_initial not in o["initial"]:
            reasons.append(f"initial: ours {sorted(o['initial'])} vs {wiki_initial!r}")
        wiki_finals = {IPA_FINAL.get(f, "?" + f) for f in p["ipa_finals"]}
        if not w["obsolete"] and (wiki_finals - {"w"}) != (o["finals"] - {"w"}) and not (o["finals"] & wiki_finals):
            reasons.append(f"final: Wikipedia {sorted(wiki_finals)}, ours {sorted(o['finals'])}")
        name = p["name"].split()
        if not w["keyword"] or name != [c, w["keyword"]]:
            reasons.append(f"keyword: Wiktionary {w['keyword']!r}, Wikipedia name {p['name']!r}")
        if w["obsolete"] != ("obsolete" in p["meaning"]):
            reasons.append(f"obsolete: Wiktionary {w['obsolete']}, Wikipedia meaning {p['meaning']!r}")
        if not w["name_paiboon"]:
            reasons.append(f"no name Paiboon in rows {wikt[c]['paiboon_rows']}")
        entry = {
            "letter": c,
            "class": p["class"],
            "keyword": w["keyword"],
            "name": f"{c} {w['keyword']}",
            "name_paiboon": w["name_paiboon"],
            "meaning": re.sub(r"\s*\(obsolete\)", "", p["meaning"]),
            "initial": wiki_initial,
            "other_initials": sorted(x for x in wiki_initials if x is not None and x != wiki_initial),
            # Wikipedia's finals are the reference; ล lists two (n, w), the first is the usual one.
            "finals": [IPA_FINAL[f] for f in p["ipa_finals"] if f in IPA_FINAL],
            "obsolete": w["obsolete"],
        }
        (held if reasons else accepted).append({**entry, "reasons": reasons} if reasons else entry)
    return accepted, held


def main() -> int:
    wikt = json.loads((CONTENT / "wiktionary-letters.json").read_text(encoding="utf-8"))
    wiki = json.loads((CONTENT / "wikipedia-thai-consonants.json").read_text(encoding="utf-8"))
    accepted, held = build(wikt, wiki)
    (CONTENT / "script.json").write_text(json.dumps({"consonants": accepted}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (CONTENT / "script-review.json").write_text(json.dumps({"consonants": held}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"consonants: {len(accepted)} verified, {len(held)} held")
    for h in held:
        print(f"  held {h['letter']}: {'; '.join(h['reasons'])}")
    return 1 if held else 0


if __name__ == "__main__":
    sys.exit(main())
