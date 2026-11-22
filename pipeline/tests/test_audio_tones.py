"""Every shipped recording of a one-syllable rising-tone word sounds rising.

Laptop only (needs Parselmouth and the committed MP3s). The measure and its
calibration are in pipeline/audio_retry.py: rising seed words score 6.1-9.6,
mid/low/falling 0-5.4. A recording that fails is held (content/audio-held.json)
and must not be in content/audio-manifest.json.
"""
import json
from pathlib import Path

import pytest

parselmouth = pytest.importorskip("parselmouth")
import audio_retry as R  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
C = ROOT / "content"
MANIFEST = json.loads((C / "audio-manifest.json").read_text(encoding="utf-8"))
HELD = json.loads((C / "audio-held.json").read_text(encoding="utf-8"))


def rising_items() -> dict[str, str]:
    """One-syllable items known to be rising: seed words, the tone chart's letter syllables and keywords."""
    out = {}
    for w in json.loads((C / "words.enriched.json").read_text(encoding="utf-8")):
        if len(w["syllables"]) == 1 and w["syllables"][0]["tone"] == "rising":
            out[w["thai"]] = "seed word"
    script = json.loads((C / "script.json").read_text(encoding="utf-8"))
    for e in script["tone_examples"]:
        if e["actual"] == "rising" and "-" not in e["paiboon"]:  # every one-syllable rising chart example
            out[e["thai"]] = e["source"]
    # Vowel examples carry their tone in the romanisation: a caron is rising (หิว hǐu).
    import unicodedata
    for v in script["vowels"]:
        for e in v["examples"][:1]:
            p = unicodedata.normalize("NFD", e["paiboon"])
            if "-" not in p and "\u030c" in p:
                out[e["thai"]] = "vowel example"
    return out


def test_controls_the_measure_tells_rising_from_mid():
    pitch = json.loads((C / "pitch.json").read_text(encoding="utf-8"))["words"]
    assert R.dip_rise(pitch["ผม"]["hz"]) >= R.PASS
    assert R.dip_rise(pitch["คน"]["hz"]) < R.PASS


@pytest.mark.parametrize("thai", sorted(rising_items()))
def test_rising_recording_rises_or_is_held(thai):
    if thai not in MANIFEST:
        return  # no recording, or held
    assert thai not in HELD, f"{thai} is held but still in the manifest"
    r = R.rise(ROOT / "public" / "audio" / MANIFEST[thai])
    assert r is not None and r >= R.PASS, f"{thai}: dip-rise {r} < {R.PASS}"


def test_letters_batch_never_replaces_an_accepted_recording():
    import audio as A
    pending = A.pending_letter_items(MANIFEST)
    assert not set(pending) & set(MANIFEST)
    # Control: these were accepted from a non-default voice or text, and are not re-planned.
    for t in ["ผี", "ฝอ", "เสือ", "ษอ"]:
        assert t in MANIFEST and t not in pending
