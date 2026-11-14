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
