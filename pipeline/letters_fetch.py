"""Fetch Wiktionary's Thai letter pages into content/wiktionary-letters.json.

One request per letter (wikitext + rendered HTML together), 2 s apart, cached
so each page is fetched once. Stores the raw Thai section and the rendered
Paiboon rows; pipeline/script.py interprets them. Wiktionary content,
CC BY-SA 4.0, attributed in the file.
"""
from __future__ import annotations

import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

from pythainlp import thai_consonants

from wiktionary import api_get

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "content" / "wiktionary-letters.json"
UA = "learn-thai-pipeline/0.1 (personal Thai learning project)"
ABOUT = ("Thai letter pages from English Wiktionary (https://en.wiktionary.org), CC BY-SA 4.0, by Wiktionary "
         "contributors: the page's Thai section (wikitext) and its rendered Paiboon rows. Fetched once by "
         "pipeline/letters_fetch.py; interpreted by pipeline/script.py.")


def fetch(page: str) -> dict:
    url = "https://en.wiktionary.org/w/api.php?" + urllib.parse.urlencode(
        {"action": "parse", "page": page, "prop": "text|wikitext", "format": "json", "formatversion": "2", "maxlag": "5"})
    data = api_get(url, page)
    if "error" in data:
        raise RuntimeError(f"no Wiktionary page for letter {page}")  # every Thai letter has one
    p = data.get("parse", {})
    wt = p.get("wikitext", "")
    i = wt.find("==Thai==")
    thai = wt[i:] if i >= 0 else ""
    # End at the next LANGUAGE heading (exactly two "="). The first version
    # cut at any line starting "==", which also matches "===Etymology===",
    # and stored only the first line of every page (2026-11-14).
    m = re.search(r"\n==[^=]", thai[9:])
    thai = thai[: m.start() + 9] if m else thai
    if "{{cln|th|" not in thai:
        raise RuntimeError(f"letter page {page}: no class category in its Thai section; refusing to cache it")
    rows = [re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", m.group(1)))).strip()
            for m in re.finditer(r"Paiboon(.*?)Royal Institute", p.get("text", ""), re.S)]
    return {"thai_section": thai, "paiboon_rows": rows, "fetched": date.today().isoformat()}


def main() -> None:
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {"_about": ABOUT}
    # An entry without a Thai section was a refusal stored as data (the maxlag
    # bug, 2026-11-13); every Thai letter page has one, so re-fetch it.
    # Re-fetch anything without a class category: that was a refusal stored as
    # data (maxlag), or a section truncated by the first slicing bug.
    todo = [c for c in thai_consonants if "{{cln|th|" not in cache.get(c, {}).get("thai_section", "")]
    for i, c in enumerate(todo):
        cache[c] = fetch(c)
        CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        if i < len(todo) - 1:
            time.sleep(2.0)
    print(f"{len(cache) - 1} letters cached, {len(todo)} fetched now")


if __name__ == "__main__":
    main()
