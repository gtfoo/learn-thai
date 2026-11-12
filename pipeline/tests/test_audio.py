"""audio.py's cache and credit guard, with a stand-in for ElevenLabs."""
import json
from datetime import datetime, timezone

import pytest

from audio import BudgetExceeded, file_name, generate, month_spent

NOW = datetime(2026, 11, 12, tzinfo=timezone.utc)


@pytest.fixture
def paths(tmp_path):
    return {"out": tmp_path / "audio", "usage": tmp_path / "usage.jsonl", "manifest": tmp_path / "manifest.json"}


class Synth:
    def __init__(self, fail_on=None):
        self.calls, self.fail_on = [], fail_on

    def __call__(self, text, voice, model):
        if text == self.fail_on:
            raise RuntimeError("API down")
        self.calls.append(text)
        return b"ID3fake-mp3-" + text.encode()


def test_generates_misses_logs_spend_and_writes_manifest(paths):
    s = Synth()
    r = generate(["กิน", "ข้าว"], "v1", "m1", s, now=NOW, **paths)
    assert (r["generated"], r["chars"], s.calls) == (2, 7, ["กิน", "ข้าว"])
    assert month_spent("2026-11", paths["usage"]) == 7
    mf = json.loads(paths["manifest"].read_text(encoding="utf-8"))
    assert mf == {"กิน": file_name("กิน", "v1", "m1"), "ข้าว": file_name("ข้าว", "v1", "m1")}


def test_a_second_run_is_a_cache_hit_and_spends_nothing(paths):
    generate(["กิน"], "v1", "m1", Synth(), now=NOW, **paths)
    s = Synth()
    r = generate(["กิน"], "v1", "m1", s, now=NOW, **paths)
    assert (r["generated"], r["chars"], s.calls) == (0, 0, [])
    assert month_spent("2026-11", paths["usage"]) == 3


def test_a_new_voice_or_model_is_a_new_file_never_an_overwrite():
    assert len({file_name("กิน", "v1", "m1"), file_name("กิน", "v2", "m1"), file_name("กิน", "v1", "m2")}) == 3


def test_the_guard_refuses_the_whole_batch_before_spending(paths):
    s = Synth()
    with pytest.raises(BudgetExceeded):
        generate(["กิน", "ข้าว"], "v1", "m1", s, cap=5, now=NOW, **paths)
    assert s.calls == [] and not paths["usage"].exists()


def test_the_guard_counts_this_months_earlier_spend(paths):
    generate(["กิน"], "v1", "m1", Synth(), cap=9, now=NOW, **paths)  # 3 spent
    with pytest.raises(BudgetExceeded):
        generate(["ข้าว", "น้ำ"], "v1", "m1", Synth(), cap=9, now=NOW, **paths)  # 3 + 4 + 3 = 10 > 9


def test_landing_exactly_on_the_cap_is_allowed(paths):
    generate(["กิน"], "v1", "m1", Synth(), cap=10, now=NOW, **paths)
    assert generate(["ข้าว", "น้ำ"], "v1", "m1", Synth(), cap=10, now=NOW, **paths)["month_total"] == 10


def test_last_months_spend_does_not_count(paths):
    generate(["กิน"], "v1", "m1", Synth(), cap=3, now=datetime(2026, 10, 31, tzinfo=timezone.utc), **paths)
    assert generate(["ข้าว"], "v1", "m1", Synth(), cap=4, now=NOW, **paths)["generated"] == 1


def test_a_failure_keeps_what_was_paid_for_and_logs_nothing_for_the_failure(paths):
    with pytest.raises(RuntimeError):
        generate(["กิน", "ข้าว"], "v1", "m1", Synth(fail_on="ข้าว"), now=NOW, **paths)
    logged = [json.loads(l)["thai"] for l in paths["usage"].read_text(encoding="utf-8").splitlines()]
    assert logged == ["กิน"]
    assert json.loads(paths["manifest"].read_text(encoding="utf-8")) == {"กิน": file_name("กิน", "v1", "m1")}
    assert not list(paths["out"].glob("*.partial"))
