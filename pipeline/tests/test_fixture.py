"""The owner-confirmed 30 words, end to end through the model.

Slow: loads thaig2p-v2.0 (~5 s, cached in ~/.cache/huggingface after the
first run). Run with `pytest -m 'not model'` to skip.
"""
import json
from pathlib import Path

import pytest

from pronounce import load_overrides, pronounce

FIXTURE = json.loads((Path(__file__).parent.parent / "fixtures" / "pronunciation-30.json").read_text(encoding="utf-8"))
WORDS = FIXTURE["words"]

pytestmark = pytest.mark.model


@pytest.mark.parametrize("w", WORDS, ids=[w["thai"] for w in WORDS])
def test_confirmed_pronunciation(w):
    assert pronounce(w["thai"]).paiboon == w["paiboon"]


def test_overrides_are_load_bearing():
    """Positive control: without overrides, exactly the words the owner marked
    model-wrong must fail. If this passes trivially, the fixture above proves
    nothing, because it would mean it cannot fail."""
    wrong = {w["thai"] for w in WORDS if pronounce(w["thai"], overrides={}).paiboon != w["paiboon"]}
    assert wrong == {w["thai"] for w in WORDS if not w["model_correct"]}


def test_every_model_wrong_word_has_an_override():
    overrides = load_overrides()
    assert {w["thai"] for w in WORDS if not w["model_correct"]} <= set(overrides)


def test_model_shortening_is_caught_by_the_cross_check():
    review = pronounce("ข้าว", overrides={}).review
    assert any("short vowel" in r for r in review), review


def test_spoken_tone_words_without_override_go_to_review():
    assert pronounce("เขา", overrides={}).review


def test_override_wins_and_is_not_reviewed():
    p = pronounce("ข้าว")
    assert (p.source, p.paiboon, p.review) == ("override", "kâao", [])
