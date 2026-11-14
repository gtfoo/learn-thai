"""Fetch the consonant table from English Wikipedia's "Thai script" article.

Cached in content/wikipedia-thai-consonants.json (CC BY-SA 4.0, Wikipedia
contributors, attributed in the file). It is the independent source for each
consonant's final sound and its keyword's English meaning, and a third check
on class and initial sound. Wiktionary's letter pages give neither the final
sound nor the meaning.
"""
from __future__ import annotations

import json
import re
import urllib.parse
from datetime import date
from pathlib import Path

from wiktionary import api_get

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "content" / "wikipedia-thai-consonants.json"


def cell_text(c: str) -> str:
    c = re.sub(r'^\s*style="[^"]*"\s*\|', "", c)          # a cell's style prefix
    c = re.sub(r"\{\{efn[^}]*\}\}", "", c)                  # footnotes
    c = re.sub(r"\{\{(?:lang\|th|IPA|Transliteration\|th)\|([^}]*)\}\}", r"\1", c)
    c = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", c)  # links
    return c.strip()


def parse(wikitext: str) -> dict[str, dict]:
    start = wikitext.index("! Initial\n! Final\n! Initial\n! Final")
    end = wikitext.index("\n|}", start)
    rows = {}
    for raw in wikitext[start:end].split("\n|-")[1:]:
        # Cells are "\n| x", or several on one line as "| x || y" (ฉ, ช, ฝ).
        cells = [cell_text(c) for c in re.split(r"\n\||\|\|", "\n" + raw.strip())[1:]]
        if len(cells) < 9:
            continue
        sym, name, rtgs, meaning, _ri, _rf, ipa_i, ipa_f, cls = cells[:9]
        letter = sym.strip()[:1]
        # A final can be listed as alternatives ("/n/ or /w/" for ล); keep them all.
        finals = [f.strip("/ ") for f in re.split(r"\s+or\s+", ipa_f)]
        rows[letter] = {"name": name, "meaning": meaning, "ipa_initial": ipa_i.strip("/"),
                        "ipa_finals": [f for f in finals if f and f != "–"], "class": cls.strip().lower()}
    return rows


def main() -> None:
    url = "https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode(
        {"action": "parse", "page": "Thai script", "prop": "wikitext", "format": "json", "formatversion": "2", "maxlag": "5"})
    wikitext = api_get(url, "Thai script")["parse"]["wikitext"]
    rows = parse(wikitext)
    CACHE.write_text(json.dumps({
        "_about": "Consonant table from English Wikipedia, 'Thai script' (https://en.wikipedia.org/wiki/Thai_script), "
                  f"CC BY-SA 4.0, Wikipedia contributors. Fetched {date.today().isoformat()} by pipeline/wikipedia_fetch.py.",
        **rows}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(rows)} consonants")


if __name__ == "__main__":
    main()


# ------------------------------------------------------------------ vowels + tones
VT_CACHE = ROOT / "content" / "wikipedia-thai-vowels-tones.json"


def _clean(c: str) -> str:
    c = re.sub(r"\{\{efn[^}]*\}\}", "", c)
    c = re.sub(r"\{\{not a typo\|([^}]*)\}\}", r"\1", c)
    c = re.sub(r"\{\{IPA\|([^}]*)\}\}", r"\1", c)
    c = re.sub(r'(?:style|rowspan|colspan|align)="[^"]*"\s*', "", c)
    c = c.replace("&nbsp;", " ").strip()
    return c.lstrip("|").strip()


def _forms(cell: str) -> list[str]:
    return [f.strip() for f in re.split(r"<br\s*/?>|,", cell) if f.strip()]


def _ipas(cell: str) -> list[str]:
    return [x.strip("/ ") for x in re.split(r"<br\s*/?>|,", cell) if x.strip("/ ")]


def parse_vowels(wikitext: str) -> list[dict]:
    """Wikipedia's short/long vowel table → [{group, short:{forms,ipa}, long:{forms,ipa}}].

    Layout handled explicitly: a spacer column between the sides on the first
    row, `colspan="5"` for a side with no partner, the ai row's forms (ใ ไ)
    continuing on the following row, and footnote markers.
    """
    s = wikitext.index('{| class="wikitable"\n! colspan="5" |Short vowels')
    e = wikitext.index("\n|}", s)
    out, group = [], None
    for raw in wikitext[s:e].split("\n|-")[1:]:
        raw = raw.strip()
        if raw.startswith("!"):
            m = re.search(r'colspan="11"\s*\|\s*([^{\n]+)', raw)
            if m:
                group = m.group(1).strip().lower()
            continue
        if not group:
            continue
        side_blank = "<<BLANK>>"
        raw = re.sub(r'\|\s*colspan="5"\s*\|', "|" + "||".join([side_blank] * 5) + "|", raw)
        cells = [_clean(c) for c in re.split(r"\|\||\n\|", "\n" + raw)[1:]]
        cells = [c for c in cells]
        if len(cells) == 11:
            cells = cells[:5] + cells[6:]  # the first row's spacer column
        if len(cells) < 10:
            # The continuation row of ai: more short-side forms (ใ◌, ไ◌, ไ◌ย).
            if out and cells:
                out[-1]["short"]["forms"] += _forms(cells[0])
            continue
        def side(c):
            if c[0] == side_blank or not c[0]:
                return None
            return {"forms": _forms(c[0]), "ipa": _ipas(c[1]), "rtgs": c[2]}
        out.append({"group": group, "short": side(cells[:5]), "long": side(cells[5:10])})
    return out


def parse_tones(wikitext: str) -> dict:
    """Wikipedia's tone chart → {(syllable type or mark): {low, mid, high}}."""
    s = wikitext.index("===Tone===")
    s = wikitext.index("{|", s)
    e = wikitext.index("\n|}", s)
    rows = {}
    for raw in wikitext[s:e].split("\n|-")[1:]:
        cells = [_clean(c) for c in re.split(r"\|\||\n\|", "\n" + raw.strip())[1:]]
        if len(cells) < 7 or raw.strip().startswith("!"):
            continue
        mark, name, _rtgs, kind, low, mid, high = cells[-7:]
        mark = re.sub(r"<[^>]+>", "", mark).strip()
        kind = re.sub(r"<br>.*", "", kind).strip()
        key = mark or kind  # unmarked rows are keyed by syllable type
        rows[key] = {"low": low, "mid": mid, "high": high, "name": name}
    return rows


def main_vowels_tones() -> None:
    url = "https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode(
        {"action": "parse", "page": "Thai script", "prop": "wikitext", "format": "json", "formatversion": "2", "maxlag": "5"})
    wikitext = api_get(url, "Thai script")["parse"]["wikitext"]
    data = {"_about": "Vowel table and tone chart from English Wikipedia, 'Thai script' (https://en.wikipedia.org/wiki/Thai_script), "
                      f"CC BY-SA 4.0, Wikipedia contributors. Fetched {date.today().isoformat()} by pipeline/wikipedia_fetch.py.",
            "vowels": parse_vowels(wikitext), "tones": parse_tones(wikitext)}
    VT_CACHE.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(data['vowels'])} vowel rows, {len(data['tones'])} tone rows")
