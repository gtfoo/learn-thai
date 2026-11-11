"""enrich.py's gatekeeping, with a stand-in model so it runs fast."""
import pytest

from enrich import enrich

FAKE = {
    "กิน": "k i n ˧",
    "ข้าว": "kh aw ˥˩",        # the real model's casual shortening
    "กินข้าว": "k i n ˧ . kh aːw ˥˩",
    "เขา": "kh aw ˩˩˦",        # spelled tone, which the cross-check cannot see
}


def model(thai):
    return FAKE[thai]


def test_doubtful_words_are_held_back_and_clean_ones_pass():
    enriched, review, _ = enrich([{"thai": t, "english": "x"} for t in ("กิน", "ข้าว", "เขา")], overrides={}, model=model)
    assert [e["thai"] for e in enriched] == ["กิน"]
    assert {r["thai"] for r in review} == {"ข้าว", "เขา"}


def test_an_override_releases_a_held_word():
    enriched, review, _ = enrich([{"thai": "ข้าว", "english": "rice"}], overrides={"ข้าว": "kh aːw ˥˩"}, model=model)
    assert (enriched[0]["paiboon"], enriched[0]["pronunciation"], review) == ("kâao", "override", [])


def test_compounds_are_reported_but_still_enriched():
    entries = [{"thai": t, "english": "x"} for t in ("กิน", "ข้าว", "กินข้าว")]
    enriched, _, comp = enrich(entries, overrides={"ข้าว": "kh aːw ˥˩"}, model=model)
    assert comp == {"กินข้าว": ["กิน", "ข้าว"]}
    assert "กินข้าว" in [e["thai"] for e in enriched]


def test_duplicate_thai_is_refused():
    with pytest.raises(ValueError, match="duplicate"):
        enrich([{"thai": "กิน", "english": "eat"}, {"thai": "กิน ", "english": "eat"}], overrides={}, model=model)


def test_syllable_detail_for_the_tone_drills():
    enriched, _, _ = enrich([{"thai": "กิน", "english": "eat"}], overrides={}, model=model)
    assert enriched[0]["syllables"] == [
        {"thai": "กิน", "paiboon": "gin", "tone": "mid", "long": False, "live": True, "consonantClass": "mid"}
    ]
