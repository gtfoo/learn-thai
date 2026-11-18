"""The class rhymes stay correct, offline, from the committed Wiktionary cache."""
import json
from pathlib import Path

import pytest

import mnemonics as M

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = json.loads((ROOT / "content" / "script.json").read_text(encoding="utf-8"))
SEED = {w["thai"]: w["paiboon"] for w in json.loads((ROOT / "content" / "words.enriched.json").read_text(encoding="utf-8"))}
CACHE = json.loads((ROOT / "content" / "wiktionary-paiboon.json").read_text(encoding="utf-8"))
ROWS = {w: v["rows"] for w, v in CACHE.items() if not w.startswith("_")}


def no_network(word):
    raise AssertionError(f"tried to fetch {word}: the cache should hold every rhyme word")


def test_committed_file_is_what_the_checker_builds():
    assert M.build(fetch=no_network) | {} == json.loads((ROOT / "content" / "mnemonics.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("cls", ["mid", "high"])
def test_covers_plus_rest_is_exactly_the_class(cls):
    doc = json.loads((ROOT / "content" / "mnemonics.json").read_text(encoding="utf-8"))[cls]
    of_class = sorted(c["letter"] for c in SCRIPT["consonants"] if c["class"] == cls)
    assert sorted(doc["covers"] + doc["rest"]) == of_class
    assert len(of_class) == {"mid": 9, "high": 11}[cls]


def test_leading_vowel_is_skipped():
    letters = {c["letter"] for c in SCRIPT["consonants"]}
    assert M.initial("ให้", letters) == "ห"
    assert M.initial("โอ่ง", letters) == "อ"


def test_control_a_low_class_word_is_refused():
    words = ["ไก่", "จิก", "เด็ก", "ตาย", "บน", "ปาก", "พ่อ"]  # พ is low class
    with pytest.raises(M.RhymeError, match="not mid class"):
        M.check("mid", words, SCRIPT["consonants"], {**ROWS, "พ่อ": ["pɔ̂ɔ"]}, SEED)


def test_control_a_word_unknown_to_wiktionary_is_refused():
    with pytest.raises(M.RhymeError, match="no Paiboon row"):
        M.check("mid", ["ไก่", "ตตตต"], SCRIPT["consonants"], {**ROWS, "ตตตต": []}, SEED)
