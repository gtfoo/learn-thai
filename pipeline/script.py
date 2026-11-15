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


# ---------------------------------------------------------------- syllables
# Verified one-syllable items: Thai spelling + Wiktionary-backed Paiboon+.
TONE_MARKS = "\u0e48\u0e49\u0e4a\u0e4b"
LEADING_VOWELS = "เแโใไ"
LOW_SONORANTS = "งญนมยรลว"
PB_VOWELS = set("aeiouɛɔəʉ")
TONE_OF_MARK = {"\u0300": "low", "\u0302": "falling", "\u0301": "high", "\u030c": "rising"}
# Spelled one way, read another, and therefore never used to drill the rules.
IRREGULAR_TONE = {"ก็": "spelled like a mid-tone syllable, always read gɔ̂ɔ (falling)"}
CHART_TONE = {"middle": "mid", "low": "low", "high": "high", "falling": "falling", "rising": "rising"}


def verified_syllables(consonants: list[dict]) -> list[tuple[str, str, str]]:
    """(thai, paiboon, source) for every verified single syllable we hold."""
    out = []
    for c in consonants:
        out.append((c["letter"] + "อ", c["name_paiboon"].split()[0], "letter sound"))
        kw_pb = c["name_paiboon"].split()[1:]
        if len(kw_pb) == 1 and "-" not in kw_pb[0]:
            out.append((c["keyword"], kw_pb[0], "letter keyword"))
    for w in json.loads((CONTENT / "words.enriched.json").read_text(encoding="utf-8")):
        if "-" not in w["paiboon"]:
            out.append((w["thai"], w["paiboon"], "seed word"))
    # Words chosen only to exemplify vowels the seed list lacks; romanised by Wiktionary.
    import wiktionary
    vx = json.loads((ROOT / "pipeline" / "fixtures" / "vowel-examples.json").read_text(encoding="utf-8"))["words"]
    for word, rows in wiktionary.lookup(vx).items():
        for v in sorted(wiktionary.variants(rows)):
            if " " not in v and "-" not in v:
                out.append((word, v, "vowel example"))
        fx = json.loads((ROOT / "pipeline" / "fixtures" / "pronunciation-30.json").read_text(encoding="utf-8"))["words"]
    for w in fx:
        if "-" not in w["paiboon"]:
            out.append((w["thai"], w["paiboon"], "fixture word"))
    seen, uniq = set(), []
    for t in out:
        if (t[0], t[1]) not in seen:
            seen.add((t[0], t[1])); uniq.append(t)
    return uniq


def spelled_class(thai: str) -> str | None:
    cons = [ch for ch in thai.lstrip(LEADING_VOWELS) if ch in pronounce.THAI_CONSONANTS]
    if not cons:
        return None
    if cons[0] == "ห" and len(cons) > 1 and cons[1] in LOW_SONORANTS:
        return "high"  # ห นำ: a silent ห lends its class (หญิง, หมู)
    if cons[0] == "อ" and len(cons) > 1 and cons[1] == "ย":
        return "mid"   # อ นำ ย (อยู่)
    return pronounce.consonant_class(cons[0])


def paiboon_shape(pb: str) -> dict:
    """Length, ending and tone of one Paiboon+ syllable."""
    nfd = unicodedata.normalize("NFD", pb)
    tone = next((TONE_OF_MARK[ch] for ch in nfd if ch in TONE_OF_MARK), "mid")
    bare = strip_marks(pb)
    i = next(k for k, ch in enumerate(bare) if ch in PB_VOWELS)
    rest = bare[i:]
    j = len(rest)
    while j and rest[j - 1] not in PB_VOWELS:
        j -= 1
    nucleus, final = rest[:j], rest[j:]
    long_ = any(nucleus[k] == nucleus[k + 1] for k in range(len(nucleus) - 1))
    if final in ("k", "t", "p"):
        kind = "dead long" if long_ else "dead short"
    elif final:
        kind = "live"
    elif long_ or (len(nucleus) >= 2 and nucleus[-2:] not in ("ia", "ʉa", "ua")):
        kind = "live"  # a long vowel, or a short one closed by a glide (ai, ao, iu)
    else:
        kind = "dead short"
    return {"tone": tone, "kind": kind, "long": long_, "nucleus": nucleus, "final": final}


def check_tones(chart: dict, syllables: list[tuple[str, str, str]]) -> tuple[list[dict], list[dict]]:
    """Predict each verified syllable's tone from the chart; return (agree, disagree)."""
    agree, disagree = [], []
    # A word with several Wiktionary variants (แกะ gɛ̀ / gɛ̌) agrees if any variant does.
    tones_of: dict[str, set] = {}
    for thai, pb, _ in syllables:
        tones_of.setdefault(thai, set()).add(paiboon_shape(pb)["tone"])
    done = set()
    for thai, pb, src in syllables:
        if thai in pronounce.SPOKEN_TONE_WORDS or thai in IRREGULAR_TONE or thai in done:
            continue
        done.add(thai)
        cls = spelled_class(thai)
        mark = next((m for m in thai if m in TONE_MARKS), None)
        shape = paiboon_shape(pb)
        row = chart.get(mark) if mark else chart.get(shape["kind"])
        predicted = CHART_TONE.get(row[cls]) if row and cls else None
        rec = {"thai": thai, "paiboon": pb, "source": src, "class": cls, "mark": mark, "kind": shape["kind"],
               "predicted": predicted, "actual": shape["tone"]}
        (agree if predicted in tones_of[thai] else disagree).append(rec)
    return agree, disagree


# ------------------------------------------------------------------- vowels
def form_regex(form: str) -> re.Pattern:
    """A vowel form with ◌ placeholders → a whole-syllable regex (tone marks removed first)."""
    parts, first = [], True
    for ch in form:
        if ch == "◌":
            parts.append("[ก-ฮ]{1,2}" if first else "[ก-ฮ]")
            first = False
        else:
            parts.append(re.escape(ch))
    return re.compile("^" + "".join(parts) + "$")


def expected_nucleus(ipa: str) -> str | None:
    from paiboon import _vowel  # the converter's own vowel table
    short_diphthong = "ʔ" in ipa  # read BEFORE stripping the mark that signals it
    ipa = ipa.replace("ʔ", "")
    if ipa == "am":
        return "a"
    try:
        v, glide, _ = _vowel(ipa)
    except ValueError:
        return None
    if short_diphthong and v in ("iia", "ʉʉa", "uua") and not glide:
        v = v[1:]  # Paiboon+ doubles only the LONG diphthongs (เ◌ียะ is ia)
    return v + (glide or "")


def build_vowels(rows: list[dict], syllables: list[tuple[str, str, str]]) -> tuple[list[dict], list[dict]]:
    accepted, held = [], []
    for r in rows:
        for length in ("short", "long"):
            side = r[length]
            if not side:
                continue
            want = {n for n in (expected_nucleus(x) for x in side["ipa"]) if n}
            examples = []
            for thai, pb, src in syllables:
                bare_thai = "".join(ch for ch in thai if ch not in TONE_MARKS)
                if any(form_regex(f).match(bare_thai) for f in side["forms"]):
                    shape = paiboon_shape(pb)
                    if shape["nucleus"] in want and (side["ipa"] != ["am"] or shape["final"] == "m"):
                        examples.append({"thai": thai, "paiboon": pb, "source": src})
            entry = {"group": r["group"], "length": length, "forms": side["forms"], "ipa": side["ipa"],
                     "paiboon": sorted(want), "examples": examples[:4]}
            (accepted if examples else held).append(entry if examples else {**entry, "reasons": ["no verified example word"]})
    return accepted, held


def main() -> int:
    wikt = json.loads((CONTENT / "wiktionary-letters.json").read_text(encoding="utf-8"))
    wiki = json.loads((CONTENT / "wikipedia-thai-consonants.json").read_text(encoding="utf-8"))
    vt = json.loads((CONTENT / "wikipedia-thai-vowels-tones.json").read_text(encoding="utf-8"))
    consonants, held_c = build(wikt, wiki)
    syll = verified_syllables(consonants)
    vowels, held_v = build_vowels(vt["vowels"], syll)
    agree, disagree = check_tones(vt["tones"], syll)
    chart = {k: {c: CHART_TONE.get(v[c]) for c in ("low", "mid", "high")} | {"name": v["name"]} for k, v in vt["tones"].items()}
    (CONTENT / "script.json").write_text(json.dumps({
        "_about": "Built by pipeline/script.py from Wiktionary and Wikipedia (CC BY-SA 4.0); see content/wiktionary-letters.json, "
                  "content/wikipedia-thai-consonants.json and content/wikipedia-thai-vowels-tones.json.",
        "consonants": consonants, "vowels": vowels, "tone_chart": chart,
        "tone_chart_evidence": {"agree": len(agree), "disagree": len(disagree)},
        # The syllables the chart was tested against, each with its Wiktionary-
        # backed tone: the tone drills' only source of "the right answer".
        "tone_examples": [{k: r[k] for k in ("thai", "paiboon", "source", "class", "mark", "kind", "actual")} for r in agree],
        "irregular_tone": IRREGULAR_TONE}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (CONTENT / "script-review.json").write_text(json.dumps(
        {"consonants": held_c, "vowels": held_v, "tone_disagreements": disagree}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"consonants: {len(consonants)} verified, {len(held_c)} held")
    print(f"vowels: {len(vowels)} forms verified by example, {len(held_v)} held (no verified example)")
    print(f"tone chart vs {len(agree) + len(disagree)} verified syllables: {len(agree)} agree, {len(disagree)} disagree")
    for d in disagree:
        print(f"  tone {d['thai']} {d['paiboon']} ({d['source']}): class {d['class']}, mark {d['mark']!r}, {d['kind']} -> chart {d['predicted']}, actual {d['actual']}")
    for h in held_c:
        print(f"  held {h['letter']}: {'; '.join(h['reasons'])}")
    return 1 if (held_c or disagree) else 0


if __name__ == "__main__":
    sys.exit(main())
