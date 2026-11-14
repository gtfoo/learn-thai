"""The IPA → Paiboon+ table, without the model."""
import pytest

from paiboon import paiboon, syllables


@pytest.mark.parametrize("ipa,expected", [
    ("kh aː ˧", "kaa"), ("kh aː ˨˩", "kàa"), ("kh aː ˥˩", "kâa"), ("kh aː ˦˥", "káa"), ("kh aː ˩˩˦", "kǎa"),
])
def test_every_tone_mark(ipa, expected):
    assert paiboon(ipa) == expected


@pytest.mark.parametrize("ipa,expected", [
    ("k aː ˧", "gaa"), ("t aː ˧", "dtaa"), ("th aː ˧", "taa"), ("p aː ˧", "bpaa"), ("ph aː ˧", "paa"),
    ("t͡ɕ aː ˧", "jaa"), ("t͡ɕh aː ˧", "chaa"), ("ŋ aː ˧", "ngaa"), ("j aː ˧", "yaa"), ("ʔ aː ˧", "aa"),
    ("k r a p̚ ˨˩", "gràp"), ("kh w aː ˧", "kwaa"),
])
def test_onsets_and_clusters(ipa, expected):
    assert paiboon(ipa) == expected


@pytest.mark.parametrize("ipa,expected", [
    ("m ɯː ˧", "mʉʉ"), ("m ɛː ˧", "mɛɛ"), ("m ɔː ˧", "mɔɔ"), ("m əː ˧", "məə"),
    ("m ia ˧", "miia"), ("m ɯa ˧", "mʉʉa"), ("m ua ˧", "muua"),
    ("m aːj ˧", "maai"), ("m aj ˧", "mai"), ("m aːw ˧", "maao"), ("m aw ˧", "mao"),
    ("h i w ˩˩˦", "hǐu"), ("m ɛːw ˧", "mɛɛo"), ("r ɔj ˨˩", "rɔ̀i"),
    # notation first seen in the seed list
    ("ph ɯa̯ n ˥˩", "pʉ̂ʉan"), ("kh ia̯ n ˩˩˦", "kǐian"), ("s ua̯j ˩˩˦", "sǔai"), ("ŋ ɤ n ˧", "ngən"),
    # ia + w is -iao, not -iau: Wiktionary has เขียว kǐao, เที่ยว tîao
    ("kh iaw ˩˩˦", "kǐao"), ("kh ia w ˩˩˦", "kǐao"), ("th iaw ˥˩", "tîao"),
])
def test_vowels_and_glides(ipa, expected):
    assert paiboon(ipa) == expected


def test_glottal_stop_on_a_dead_short_vowel_is_dropped():
    assert paiboon("kh aʔ ˥˩") == "kâ"


def test_trailing_empty_syllable_is_ignored():
    # The model writes น้ำ as "n aː m ˦˥ ." with a stray separator.
    assert paiboon("n aː m ˦˥ .") == "náam"


def test_vowel_length_is_reported():
    assert [s.long for s in syllables("s a ˨˩ . b aːj ˧")] == [False, True]


def test_diphthongs_written_non_syllabic_count_as_long():
    assert syllables("ph ɯa̯ n ˥˩")[0].long is True


@pytest.mark.parametrize("bad", ["kh aː ˥", "q aː ˧", "kh xx ˧", "kh ˧"])
def test_unknown_notation_raises_instead_of_passing_through(bad):
    with pytest.raises(ValueError):
        paiboon(bad)
