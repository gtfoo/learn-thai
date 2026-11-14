"""The consonant data and its three-way check, from the committed caches (offline)."""
import copy
import json
from collections import Counter
from pathlib import Path

import pronounce
import script

ROOT = Path(__file__).resolve().parent.parent.parent
WIKT = json.loads((ROOT / "content" / "wiktionary-letters.json").read_text(encoding="utf-8"))
WIKI = json.loads((ROOT / "content" / "wikipedia-thai-consonants.json").read_text(encoding="utf-8"))


def test_all_44_verified_with_the_standard_class_counts():
    accepted, held = script.build(WIKT, WIKI)
    assert held == []
    assert len(accepted) == 44
    assert Counter(c["class"] for c in accepted) == {"mid": 9, "high": 11, "low": 24}


def test_the_obsolete_pair():
    accepted, _ = script.build(WIKT, WIKI)
    assert sorted(c["letter"] for c in accepted if c["obsolete"]) == ["ฃ", "ฅ"]


def test_known_letters():
    by = {c["letter"]: c for c in script.build(WIKT, WIKI)[0]}
    assert (by["ก"]["name"], by["ก"]["name_paiboon"], by["ก"]["meaning"]) == ("ก ไก่", "gɔɔ gài", "chicken")
    assert (by["ข"]["class"], by["ข"]["initial"], by["ข"]["finals"]) == ("high", "k", ["k"])
    assert by["ฑ"]["other_initials"] == ["d"]          # มณฑล mon-ton, บัณฑิต ban-dìt
    assert by["ฮ"]["keyword"] == "นกฮูก"                 # split across two links on its page
    assert by["อ"]["initial"] == "" and by["อ"]["finals"] == []


def test_control_a_wrong_class_in_our_table_is_held(monkeypatch):
    """Positive control: the agent-written table is what is being checked."""
    monkeypatch.setattr(pronounce, "MID", pronounce.MID - {"ก"})
    _, held = script.build(WIKT, WIKI)
    assert [h["letter"] for h in held] == ["ก"] and "class" in held[0]["reasons"][0]


def test_control_a_wrong_final_in_wikipedia_is_held():
    wiki = copy.deepcopy(WIKI)
    wiki["ก"]["ipa_finals"] = ["n"]
    _, held = script.build(WIKT, wiki)
    assert [h["letter"] for h in held] == ["ก"] and "final" in held[0]["reasons"][0]


def test_control_a_keyword_disagreement_is_held():
    wiki = copy.deepcopy(WIKI)
    wiki["ข"]["name"] = "ข ขวด"
    _, held = script.build(WIKT, wiki)
    assert [h["letter"] for h in held] == ["ข"] and "keyword" in held[0]["reasons"][0]


# --------------------------------------------------------- vowels and tones
VT = json.loads((ROOT / "content" / "wikipedia-thai-vowels-tones.json").read_text(encoding="utf-8"))


def _syllables():
    return script.verified_syllables(script.build(WIKT, WIKI)[0])


def test_the_tone_chart_predicts_every_verified_syllable():
    agree, disagree = script.check_tones(VT["tones"], _syllables())
    assert disagree == []
    assert len(agree) >= 150


def test_control_a_flipped_chart_cell_is_caught():
    """Positive control: if the chart said low-class live syllables are high,
    the letter sounds alone (คอ, งอ, …) must contradict it."""
    tones = copy.deepcopy(VT["tones"])
    tones["live"]["low"] = "high"
    _, disagree = script.check_tones(tones, _syllables())
    assert len(disagree) >= 20


def test_control_the_irregular_list_is_load_bearing(monkeypatch):
    monkeypatch.setattr(script, "IRREGULAR_TONE", {})
    _, disagree = script.check_tones(VT["tones"], _syllables())
    assert [d["thai"] for d in disagree] == ["ก็"]


def test_every_shipped_vowel_has_a_verified_example():
    vowels, held = script.build_vowels(VT["vowels"], _syllables())
    assert vowels and all(v["examples"] for v in vowels)
    ai = next(v for v in vowels if "ไ◌" in v["forms"])
    assert "ไก่" in [e["thai"] for e in ai["examples"]]


def test_short_diphthongs_are_not_doubled():
    assert script.expected_nucleus("iaʔ") == "ia" and script.expected_nucleus("ia") == "iia"
