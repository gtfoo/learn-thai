"""validate.py's gate, against the real seed list and cast."""
import json
from pathlib import Path

import pytest

from validate import check, validate

ROOT = Path(__file__).resolve().parent.parent.parent
WORDS = {w["thai"]: w for w in json.loads((ROOT / "content" / "words.enriched.json").read_text(encoding="utf-8"))}
CAST = {c["id"]: c for c in json.loads((ROOT / "content" / "characters.json").read_text(encoding="utf-8"))["characters"]}


def reasons(thai, speaker, english="x"):
    return check({"thai": thai, "english": english, "speaker": speaker}, WORDS, CAST)[1]


@pytest.mark.parametrize("thai,speaker", [
    ("ห้องน้ำอยู่ที่ไหนครับ", "somchai"),
    ("คุณชอบกาแฟไหมคะ", "malee"),
    ("ฉันไม่เข้าใจค่ะ", "pa-noi"),
    ("ผมอยากดื่มน้ำเย็น", "khun-wit"),
])
def test_good_sentences_pass(thai, speaker):
    assert reasons(thai, speaker) == []


def test_control_one_sentence_two_faults_both_reported():
    """Positive control: an unknown word AND a wrong particle must both be named."""
    r = reasons("ขอข้าวผัดครับ", "malee")  # ผัด is not a seed word; Malee is female
    assert any("not in the word list: ผัด" in x for x in r), r
    assert any("female but says ครับ" in x for x in r), r


@pytest.mark.parametrize("thai,speaker,needle", [
    ("ผมไม่เข้าใจค่ะ", "malee", "female but says ผม"),
    ("ฉันชอบกาแฟครับ", "somchai", "male but says ฉัน"),
    ("ฉันชอบกาแฟคะ", "malee", "คะ is for questions"),
    ("คุณชอบกาแฟไหมค่ะ", "malee", "a question takes คะ"),
    ("ไม่ครับ", "somchai", "2 tokens"),
    ("ห้องน้ำอยู่ที่ไหนครับ", "nobody", "unknown speaker"),
])
def test_each_rule_fires(thai, speaker, needle):
    assert any(needle in x for x in reasons(thai, speaker)), reasons(thai, speaker)


def test_no_english_is_rejected():
    assert "no English" in reasons("ผมกินข้าว", "somchai", english=" ")


def test_accepted_sentences_assemble_romanisation_from_verified_words():
    accepted, rejected = validate({"001": [{"thai": "ผมกินข้าว", "english": "I eat rice.", "speaker": "somchai"}]}, WORDS, CAST)
    assert rejected == []
    assert accepted[0]["tokens"] == ["ผม", "กิน", "ข้าว"]
    assert accepted[0]["paiboon"] == "pǒm gin kâao"


def test_duplicates_across_batches_are_rejected():
    s = {"thai": "ผมกินข้าว", "english": "I eat rice.", "speaker": "somchai"}
    accepted, rejected = validate({"001": [s], "002": [s]}, WORDS, CAST)
    assert len(accepted) == 1 and rejected[0]["reasons"] == ["duplicate"]
