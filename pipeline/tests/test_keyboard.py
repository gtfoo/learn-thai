"""The keyboard map is the X keyboard database's Thai layout, matched by Unicode name."""
import json
from pathlib import Path

import pytest

import keyboard

ROOT = Path(__file__).resolve().parents[2]
COMMITTED = json.loads((ROOT / "content" / "keyboard-th.json").read_text())


def test_names_match_unicode():
    names = keyboard.thai_by_name()
    assert names["kokai"] == "ก" and names["saraam"] == "ำ" and names["maihanakat"] == "ั"
    assert names["thonangmontho"] == "ฑ" and names["leknung"] == "๑"


@pytest.mark.skipif(not Path(keyboard.XKB).exists(), reason="no X keyboard database on this machine")
def test_committed_map_is_what_the_database_says():
    rows = keyboard.parse(Path(keyboard.XKB).read_text())
    assert COMMITTED["rows"][2][2] == rows["AC03"] == ["ก", "ฏ"]
    assert COMMITTED["rows"][0][3] == rows["AE04"]


def test_every_letter_once_and_an_unknown_keysym_refuses():
    flat = [ch for row in COMMITTED["rows"] for key in row for ch in key]
    script = json.loads((ROOT / "content" / "script.json").read_text())
    for c in script["consonants"]:
        assert flat.count(c["letter"]) == 1, c["letter"]
    with pytest.raises(SystemExit):  # control: a name Unicode does not have
        keyboard.parse('xkb_symbols "basic" {\n    key <AE01>\t{[ Thai_nosuchletter,\tplus ]};\n};')
