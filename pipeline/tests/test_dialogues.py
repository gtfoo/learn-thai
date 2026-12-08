"""The dialogues stay verified (pipeline/dialogues.py), with controls."""
import json
from pathlib import Path

import dialogues as D

ROOT = Path(__file__).resolve().parents[2]
C = ROOT / "content"
WORDS = {w["thai"]: w for w in json.loads((C / "words.enriched.json").read_text(encoding="utf-8"))}
CAST = {c["id"]: c for c in json.loads((C / "characters.json").read_text(encoding="utf-8"))["characters"]}
SOURCE = json.loads((C / "dialogues" / "source.json").read_text(encoding="utf-8"))


def test_committed_file_is_what_the_checker_builds():
    out, problems = D.build(SOURCE, WORDS, CAST)
    assert problems == []
    assert out == json.loads((C / "dialogues.json").read_text(encoding="utf-8"))


def test_one_dialogue_per_word_unit():
    assert sorted(d["unit"] for d in SOURCE) == ["w1", "w2", "w3", "w4", "w5", "w6", "w7", "w8"]


def _one(line=None, question=None):
    d = {"unit": "w9", "title": "t", "lines": [line or {"speaker": "malee", "thai": "ทำไมคะ", "english": "Why?"}],
         "questions": [question or {"q": "q", "options": ["a", "b", "c"], "answer": "a"}]}
    return D.build([d], WORDS, CAST)[1]


def test_controls_each_kind_of_bad_line_is_rejected():
    assert _one() == []  # the control line itself is fine
    assert _one({"speaker": "malee", "thai": "ผมหิวครับ", "english": "x"})  # a woman saying ผม/ครับ
    assert _one({"speaker": "somchai", "thai": "ผมกินทุเรียนครับ", "english": "x"})  # ทุเรียน is not in the word list
    assert _one({"speaker": "somchai", "thai": "ครับ", "english": "x"})  # one token
    assert _one(question={"q": "q", "options": ["a", "b", "c"], "answer": "d"})  # answer not an option


def test_a_question_with_กี่_takes_คะ_and_not_ค่ะ():
    import validate as V
    ok = {"speaker": "malee", "thai": "ตอนนี้กี่โมงคะ", "english": "What time is it?"}
    bad = {"speaker": "malee", "thai": "ตอนนี้กี่โมงค่ะ", "english": "What time is it?"}
    assert V.check(ok, WORDS, CAST)[1] == []
    assert V.check(bad, WORDS, CAST)[1]  # control: the statement particle in a question is refused
