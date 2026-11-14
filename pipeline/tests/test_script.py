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
