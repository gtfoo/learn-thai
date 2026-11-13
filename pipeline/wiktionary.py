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


def api_get(url: str, what: str) -> dict:
    """GET a MediaWiki API URL, retrying refusals rather than reading them as data.

    Two refusals look like answers and must not be cached as one. HTTP 429:
    measured, unthrottled requests are refused after about 10. And a maxlag
    error, which arrives as HTTP 200 with an "error" body when the database
    replicas lag. On 2026-11-13 that came back for 18 letter pages in a row,
    and the first version stored all 18 as "no data". Only "missingtitle"
    means the page is absent; any other error raises, never returns empty.
    """
    for attempt in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=20) as r:
                data = json.load(r)
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            time.sleep(float(e.headers.get("Retry-After") or 5 * (attempt + 1)))
            continue
        code = data.get("error", {}).get("code")
        if code == "maxlag":
            time.sleep(5 * (attempt + 1))
            continue
        if code and code != "missingtitle":
            raise RuntimeError(f"Wiktionary error for {what}: {code}")
        return data
    raise RuntimeError(f"Wiktionary still refusing after 8 tries: {what}")


def _fetch_rows(word: str) -> list[str]:
    url = API + "?" + urllib.parse.urlencode(
        {"action": "parse", "page": word, "prop": "text", "format": "json", "formatversion": "2", "maxlag": "5"}
    )
    data = api_get(url, word)
    if data.get("error", {}).get("code") == "missingtitle":
        return []  # the page genuinely does not exist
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
