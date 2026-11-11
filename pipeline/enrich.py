"""content/words.json → content/words.enriched.json + content/pronunciation-review.json

    pipeline/.venv/bin/python pipeline/enrich.py

Input: a list of {"thai", "english", "tags"?}. Every word is pronounced
(pronounce.py). A word whose model result the cross-check doubts is NOT
enriched: it goes to the review file with the reasons, and stays out until
the owner adds an override. That is the point of the review file. A doubtful
word that shipped anyway would teach a wrong tone with full confidence.

Compounds (an entry that segments entirely into other entries, like กินข้าว
when กิน and ข้าว are both listed) are reported but still enriched. That is a
curriculum question, not a pronunciation error.

Exit status is 1 when anything is waiting for review, so a script cannot
mistake a partial enrichment for a complete one.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from pronounce import load_overrides, pronounce

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"


def compounds(words: list[str]) -> dict[str, list[str]]:
    from pythainlp.tokenize import word_tokenize
    from pythainlp.util import dict_trie

    found = {}
    for w in words:
        others = [x for x in words if x != w]
        if not others:
            continue
        parts = word_tokenize(w, custom_dict=dict_trie(others), engine="newmm")
        if len(parts) > 1 and all(p in others for p in parts):
            found[w] = parts
    return found


def enrich(entries: list[dict], overrides: dict[str, str] | None = None, model=None) -> tuple[list[dict], list[dict], dict]:
    overrides = load_overrides() if overrides is None else overrides
    seen, enriched, review = set(), [], []
    for e in entries:
        thai = e["thai"].strip()
        if thai in seen:
            raise ValueError(f"duplicate entry {thai!r}: thai is the import key and must be unique")
        seen.add(thai)
        p = pronounce(thai, overrides=overrides, model=model)
        if p.review:
            review.append({"thai": thai, "english": e["english"], "model_ipa": p.ipa, "model_paiboon": p.paiboon, "reasons": p.review})
            continue
        enriched.append({
            "thai": thai,
            "english": e["english"],
            "tags": e.get("tags", []),
            "paiboon": p.paiboon,
            "syllables": p.syllables,
            "pronunciation": p.source,
        })
    return enriched, review, compounds(sorted(seen))


def main() -> int:
    entries = json.loads((CONTENT / "words.json").read_text(encoding="utf-8"))
    enriched, review, comp = enrich(entries)
    (CONTENT / "words.enriched.json").write_text(json.dumps(enriched, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (CONTENT / "pronunciation-review.json").write_text(
        json.dumps({"_about": "Model results the cross-check doubts. Add the correct IPA to pronunciation-overrides.json, then re-run enrich.py.", "words": review, "compounds": comp}, ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )
    print(f"{len(enriched)} enriched, {len(review)} waiting for review, {len(comp)} compound(s)")
    for r in review:
        print(f"  review {r['thai']} ({r['model_paiboon']}): {'; '.join(r['reasons'])}")
    for w, parts in comp.items():
        print(f"  compound {w} = {' + '.join(parts)}")
    return 1 if review else 0


if __name__ == "__main__":
    sys.exit(main())
