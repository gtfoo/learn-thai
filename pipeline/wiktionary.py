"""Paiboon+ romanisations from English Wiktionary: the independent reference.

Why this exists: the pipeline first treated the owner as the authority on
pronunciation, and the owner is the learner. On 2026-11-12 they said so
plainly. Wiktionary's Thai entries carry a Paiboon row written by its
editors, so a model result can be checked against something that is
neither the model nor us. Measured on 116 words: 112 agreed outright, and
the 4 that did not exposed a real converter bug (long diphthongs).

Lookups are cached in content/wiktionary-paiboon.json, which is committed:
enrichment is then reproducible offline, and Wiktionary is asked about each
word once. The cached rows are Wiktionary content, CC BY-SA 4.0, attributed
in that file.

A variant ending in "-" is a bound form used inside compounds (คุณ has
"kun-ná-", as in คุณภาพ) and is never a standalone pronunciation.
"""
from __future__ import annotations

import html
import json
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "content" / "wiktionary-paiboon.json"
API = "https://en.wiktionary.org/w/api.php"
UA = "learn-thai-pipeline/0.1 (personal Thai learning project)"
ABOUT = (
    "Paiboon romanisation rows from English Wiktionary (https://en.wiktionary.org), "
    "CC BY-SA 4.0, by Wiktionary contributors. One entry per word, fetched once by "
    "pipeline/wiktionary.py. rows: the raw Paiboon cells; [] means the page has no Paiboon row "
    "or does not exist."
)


def _load() -> dict:
    if CACHE.exists():
        return json.loads(CACHE.read_text(encoding="utf-8"))
    return {"_about": ABOUT}


def _save(cache: dict) -> None:
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def _fetch_rows(word: str) -> list[str]:
    url = API + "?" + urllib.parse.urlencode(
        {"action": "parse", "page": word, "prop": "text", "format": "json", "formatversion": "2", "maxlag": "5"}
    )
    for attempt in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=20) as r:
                data = json.load(r)
            break
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            # Measured: unthrottled requests are refused after about 10.
            time.sleep(float(e.headers.get("Retry-After") or 5 * (attempt + 1)))
    else:
        raise RuntimeError(f"Wiktionary still rate-limiting after 6 tries: {word}")
    if "error" in data:  # missingtitle: no such page
        return []
    text = data.get("parse", {}).get("text", "")
    return [
        re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", m.group(1)))).strip()
        for m in re.finditer(r"Paiboon(.*?)Royal Institute", text, re.S)
    ]


def lookup(words: list[str], fetch=_fetch_rows, pause: float = 2.0) -> dict[str, list[str]]:
    """Raw Paiboon rows per word, from the cache, fetching only what is missing."""
    cache = _load()
    missing = [w for w in words if w not in cache]
    for i, w in enumerate(missing):
        cache[w] = {"rows": fetch(w), "fetched": date.today().isoformat()}
        _save(cache)  # after every word, so an interrupted run keeps its progress
        if pause and i < len(missing) - 1:
            time.sleep(pause)
    return {w: cache[w]["rows"] for w in words}


def variants(rows: list[str]) -> set[str]:
    out = set()
    for r in rows:
        for v in r.replace("(", " ").replace(")", " ").replace(",", " ").split():
            if v.endswith("-") or not any(ch.isalpha() for ch in v):
                continue
            out.add(unicodedata.normalize("NFC", v))
    return out


def agrees(paiboon: str, rows: list[str]) -> bool:
    return unicodedata.normalize("NFC", paiboon) in variants(rows)
