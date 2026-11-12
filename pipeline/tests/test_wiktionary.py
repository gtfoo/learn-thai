"""The Wiktionary reference: parsing, and the fixture checked against it offline."""
import json
from pathlib import Path

import wiktionary
from wiktionary import agrees, variants

FIXTURE = json.loads((Path(__file__).parent.parent / "fixtures" / "pronunciation-30.json").read_text(encoding="utf-8"))["words"]


def test_bound_forms_are_not_standalone_pronunciations():
    # คุณ's row lists the compound-joining form kun-ná-, which the model read.
    assert variants(["kun kun-ná-"]) == {"kun"}


def test_multiple_variants_in_one_row():
    assert agrees("kâ", ["kâ kà"]) and agrees("kà", ["kâ kà"])


def test_every_fixture_word_agrees_with_wiktionary():
    """The independent check on the 30-word fixture. The owner is a learner, so
    their 2026-11-11 'all correct' confirmed the agent's drafts; this confirms
    them against Wiktionary's editors, from the committed cache."""
    cache = json.loads(wiktionary.CACHE.read_text(encoding="utf-8"))
    missing = [w["thai"] for w in FIXTURE if not cache.get(w["thai"], {}).get("rows")]
    assert missing == []
    wrong = [(w["thai"], w["paiboon"], cache[w["thai"]]["rows"]) for w in FIXTURE if not agrees(w["paiboon"], cache[w["thai"]]["rows"])]
    assert wrong == []


def test_the_check_can_fail():
    """Positive control for the test above."""
    assert not agrees("kǎo", ["káo"])
