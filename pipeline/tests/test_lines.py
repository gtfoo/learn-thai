"""Character lines shown in the app must pass the same gate as lesson sentences."""
import json
from pathlib import Path

from validate import validate

ROOT = Path(__file__).resolve().parent.parent.parent
WORDS = {w["thai"]: w for w in json.loads((ROOT / "content" / "words.enriched.json").read_text(encoding="utf-8"))}
CAST = {c["id"]: c for c in json.loads((ROOT / "content" / "characters.json").read_text(encoding="utf-8"))["characters"]}


def test_every_shown_line_passes_the_validator_and_matches_its_source():
    source = json.loads((ROOT / "content" / "lines" / "finish-source.json").read_text(encoding="utf-8"))
    accepted, rejected = validate({"finish": source}, WORDS, CAST)
    assert rejected == []
    shown = json.loads((ROOT / "content" / "lines.json").read_text(encoding="utf-8"))["finish"]
    assert [(x["thai"], x["paiboon"]) for x in shown] == [(a["thai"], a["paiboon"]) for a in accepted]
    assert {x["speaker"] for x in shown} == set(CAST)  # every speaker has a line
