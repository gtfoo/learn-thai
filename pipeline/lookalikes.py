"""Lookalike consonants, measured, not chosen.

Owner, 2026-12-12: most letter-name misses were a handful of letters, so the
app asks lookalikes against each other. Which letters look alike is measured
here: each everyday consonant is drawn in Sarabun (the app's Thai font),
aligned on a common baseline, and every pair is scored by pixel overlap
(intersection over union, best of a few small horizontal shifts). Pairs at or
above THRESHOLD go to content/lookalikes.json with their score.

    .venv/bin/python lookalikes.py        # needs Pillow; fetches the font once

The font is fetched into pipeline/.cache (gitignored). Sarabun is OFL.
"""
import itertools
import json
import pathlib
import sys
import urllib.request

from PIL import Image, ImageDraw, ImageFont

HERE = pathlib.Path(__file__).parent
ROOT = HERE.parent
FONT_URL = "https://github.com/google/fonts/raw/main/ofl/sarabun/Sarabun-Regular.ttf"
FONT = HERE / ".cache" / "Sarabun-Regular.ttf"
THRESHOLD = 0.68
SHIFTS = (-4, -2, 0, 2, 4)


def font_path() -> pathlib.Path:
    if not FONT.exists():
        FONT.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(FONT_URL, FONT)
    return FONT


def pixels(ch: str, font) -> set[tuple[int, int]]:
    im = Image.new("L", (260, 260), 0)
    ImageDraw.Draw(im).text((40, 20), ch, font=font, fill=255)
    bb = im.getbbox()
    g = im.crop(bb)
    out = Image.new("L", (200, 220), 0)
    out.paste(g, ((200 - g.width) // 2, bb[1]))  # same baseline, centred
    return {(x, y) for y in range(220) for x in range(200) if out.getpixel((x, y)) > 100}


def overlap(a: set, b: set) -> float:
    best = 0.0
    for dx in SHIFTS:
        sb = {(x + dx, y) for x, y in b}
        best = max(best, len(a & sb) / len(a | sb))
    return best


def measure(letters: list[str], font) -> list[tuple[float, str, str]]:
    px = {c: pixels(c, font) for c in letters}
    return sorted(((round(overlap(px[a], px[b]), 3), a, b) for a, b in itertools.combinations(letters, 2)), reverse=True)


def main() -> int:
    script = json.loads((ROOT / "content" / "script.json").read_text())
    letters = [c["letter"] for c in script["consonants"] if not c["obsolete"]]
    font = ImageFont.truetype(str(font_path()), 160)
    pairs = [p for p in measure(letters, font) if p[0] >= THRESHOLD]
    out = {
        "source": "pipeline/lookalikes.py: pixel overlap (IoU) of each pair drawn in Sarabun Regular, best of small horizontal shifts",
        "threshold": THRESHOLD,
        "pairs": [{"a": a, "b": b, "overlap": v} for v, a, b in pairs],
    }
    (ROOT / "content" / "lookalikes.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(pairs)} pairs at or above {THRESHOLD}: " + " ".join(f"{a}{b}" for _, a, b in pairs))
    return 0


if __name__ == "__main__":
    sys.exit(main())
