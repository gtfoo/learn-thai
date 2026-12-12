"""The lookalike pairs are a measurement: rerun it and get the same pairs."""
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
COMMITTED = json.loads((ROOT / "content" / "lookalikes.json").read_text())

lookalikes = pytest.importorskip("lookalikes")


@pytest.mark.skipif(not lookalikes.FONT.exists(), reason="Sarabun not fetched (run lookalikes.py once)")
def test_rerun_gives_the_committed_pairs_and_unalike_letters_score_low():
    from PIL import ImageFont
    font = ImageFont.truetype(str(lookalikes.FONT), 160)
    script = json.loads((ROOT / "content" / "script.json").read_text())
    letters = [c["letter"] for c in script["consonants"] if not c["obsolete"]]
    got = [p for p in lookalikes.measure(letters, font) if p[0] >= COMMITTED["threshold"]]
    assert [(a, b) for _, a, b in got] == [(p["a"], p["b"]) for p in COMMITTED["pairs"]]
    # Control: two letters nobody confuses are far below the threshold.
    px = {c: lookalikes.pixels(c, font) for c in ["ก", "ฮ"]}
    assert lookalikes.overlap(px["ก"], px["ฮ"]) < COMMITTED["threshold"] - 0.1
