"""Thai grapheme-to-phoneme via pythainlp/thaig2p-v2.0, called directly.

PyThaiNLP 5.4's own `thaig2p_v2` engine wraps the model in transformers'
`text2text-generation` pipeline, which transformers 5 removed, so it cannot
run on a current install. This does what that wrapper did, minus the pipeline.

Output is IPA: phones separated by spaces, syllables by " . ", and each
syllable ending in Chao tone letters (˧ mid, ˨˩ low, ˥˩ falling, ˦˥ high,
˩˩˦ rising).
"""
from __future__ import annotations

from functools import lru_cache

MODEL = "pythainlp/thaig2p-v2.0"
# Pinned by commit, never "main": a silent model update would change every
# pronunciation while no file in this repo changed. This is Hugging Face's
# SFconvertbot PR #2, a safetensors copy of the maintainer's main commit
# 208e1806. Unpinned, transformers 5 quietly loaded this PR branch anyway.
# Verified 2026-11-11: all 259 tensors equal main's pytorch_model.bin, and
# safetensors avoids unpickling. Re-run tests/test_fixture.py before moving it.
REVISION = "508db09a4155563c30f5a5f2b9e8fcc38047987e"


@lru_cache(maxsize=1)
def _model():
    from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

    tok = AutoTokenizer.from_pretrained(MODEL, revision=REVISION)
    mod = AutoModelForSeq2SeqLM.from_pretrained(MODEL, revision=REVISION, use_safetensors=True)
    mod.eval()
    return tok, mod


def g2p(thai: str) -> str:
    tok, mod = _model()
    ids = tok(thai, return_tensors="pt")
    out = mod.generate(**ids, max_new_tokens=96)
    return tok.decode(out[0], skip_special_tokens=True).strip()
