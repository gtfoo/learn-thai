"""enrich.py's gatekeeping, with a stand-in model so it runs fast."""
import pytest

from enrich import enrich

FAKE = {
    "กิน": "k i n ˧",
    "ใช่": "d aj ˥˩",          # the real model's wrong consonant
    "ทำ": "th a m ˧",
    "อาหาร": "ʔ aː ˧ . h aː n ˩˩˦",
    "เรา": "r aw ˧",
    "ข้าว": "kh aw ˥˩",        # the real model's casual shortening
    "กินข้าว": "k i n ˧ . kh aːw ˥˩",
    "เขา": "kh aw ˩˩˦",        # spelled tone, which the cross-check cannot see
}


def model(thai):
    return FAKE[thai]


def NOWIKT(words):
    return {}


def test_doubtful_words_are_held_back_and_clean_ones_pass():
    enriched, review, _ = enrich([{"thai": t, "english": "x"} for t in ("กิน", "ข้าว", "เขา")], overrides={}, model=model, wikt=NOWIKT)
    assert [e["thai"] for e in enriched] == ["กิน"]
    assert {r["thai"] for r in review} == {"ข้าว", "เขา"}


def test_an_override_releases_a_held_word():
    enriched, review, _ = enrich([{"thai": "ข้าว", "english": "rice"}], overrides={"ข้าว": "kh aːw ˥˩"}, model=model, wikt=NOWIKT)
    assert (enriched[0]["paiboon"], enriched[0]["pronunciation"], review) == ("kâao", "override", [])


def test_compounds_are_reported_but_still_enriched():
    entries = [{"thai": t, "english": "x"} for t in ("กิน", "ข้าว", "กินข้าว")]
    enriched, _, comp = enrich(entries, overrides={"ข้าว": "kh aːw ˥˩"}, model=model, wikt=NOWIKT)
    assert comp == {"กินข้าว": ["กิน", "ข้าว"]}
    assert "กินข้าว" in [e["thai"] for e in enriched]


def test_duplicate_thai_is_refused():
    with pytest.raises(ValueError, match="duplicate"):
        enrich([{"thai": "กิน", "english": "eat"}, {"thai": "กิน ", "english": "eat"}], overrides={}, model=model, wikt=NOWIKT)


def test_syllable_detail_for_the_tone_drills():
    enriched, _, _ = enrich([{"thai": "กิน", "english": "eat"}], overrides={}, model=model, wikt=NOWIKT)
    assert enriched[0]["syllables"] == [
        {"thai": "กิน", "paiboon": "gin", "tone": "mid", "long": False, "live": True, "consonantClass": "mid"}
    ]


def test_unreadable_model_output_goes_to_review_instead_of_aborting():
    odd = dict(FAKE, ฟฟ="kh ʘ ˧")
    enriched, review, _ = enrich([{"thai": "ฟฟ", "english": "x"}, {"thai": "กิน", "english": "eat"}], overrides={}, model=odd.get, wikt=NOWIKT)
    assert [e["thai"] for e in enriched] == ["กิน"]
    assert "notation not understood" in review[0]["reasons"][0]


@pytest.mark.parametrize("thai", ["ทำ", "อาหาร", "เรา"])
def test_regular_spellings_are_not_false_alarms(thai):
    """ำ gives m, a final ร gives n, and the า of เ-า is short: each was a false
    alarm in the first cross-check design, measured on the seed draft."""
    enriched, review, _ = enrich([{"thai": thai, "english": "x"}], overrides={}, model=model, wikt=NOWIKT)
    assert review == [] and [e["thai"] for e in enriched] == [thai]


def test_a_consonant_from_no_letter_in_the_word_is_held():
    _, review, _ = enrich([{"thai": "ใช่", "english": "yes"}], overrides={}, model=model, wikt=NOWIKT)
    assert "come from no letter" in review[0]["reasons"][0]


def test_wiktionary_agreement_clears_a_cross_check_false_alarm():
    # ใช่'s fake reading is wrong, so use a word whose only flag is a false one.
    fake = dict(FAKE, ตลาด="t a ˨˩ . l aː t̚ ˨˩")  # rules see one syllable
    enriched, review, _ = enrich([{"thai": "ตลาด", "english": "market"}], overrides={}, model=fake.get,
                                 wikt=lambda ws: {"ตลาด": ["dtà-làat"]})
    assert review == [] and enriched[0]["verified"] == "wiktionary"


def test_wiktionary_disagreement_holds_even_an_override():
    enriched, review, _ = enrich([{"thai": "กิน", "english": "eat"}], overrides={"กิน": "k i n ˥˩"}, model=model,
                                 wikt=lambda ws: {"กิน": ["gin"]})
    assert enriched == [] and "Wiktionary Paiboon says gin" in review[0]["reasons"][-1]


def test_no_wiktionary_entry_falls_back_to_the_cross_checks():
    enriched, _, _ = enrich([{"thai": "กิน", "english": "eat"}], overrides={}, model=model, wikt=NOWIKT)
    assert enriched[0]["verified"] is None
