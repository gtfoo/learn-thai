"""Where each Thai character is on the standard Thai keyboard (Kedmanee).

Read from the X keyboard database (`/usr/share/X11/xkb/symbols/th`, block
"basic", the layout Linux, and every phone Thai keyboard, follows). Keys are
named by keysym (Thai_kokai); each name is matched to its Unicode character by
name (THAI CHARACTER KO KAI), so nothing here is typed by hand. Writes
content/keyboard-th.json: four rows, each key its unshifted and shifted
character. Number-row digits and punctuation are kept as they are.

    .venv/bin/python keyboard.py [path-to-xkb-th]
"""
import json
import pathlib
import re
import sys
import unicodedata

ROOT = pathlib.Path(__file__).parent.parent
XKB = "/usr/share/X11/xkb/symbols/th"
ROWS = [("AE", 12), ("AD", 12), ("AC", 11), ("AB", 10)]
ASCII = {"slash": "/", "minus": "-", "plus": "+", "quotedbl": '"', "comma": ",", "period": ".", "question": "?",
         "parenleft": "(", "parenright": ")", "underscore": "_", "percent": "%"}


def thai_by_name() -> dict[str, str]:
    """keysym-style name (kokai, saraam, maihanakat) -> character, from Unicode's own names."""
    out = {}
    for cp in range(0x0E01, 0x0E5C):
        try:
            name = unicodedata.name(chr(cp))
        except ValueError:
            continue
        short = re.sub(r"^THAI (CHARACTER|DIGIT|CURRENCY SYMBOL) ", "", name).replace(" ", "").replace("-", "").lower()
        out[short] = chr(cp)
    out["baht"] = "฿"
    # Thai digits: keysym leknung..lekkao, Unicode THAI DIGIT ONE..NINE.
    for i, n in enumerate(["leksun", "leknung", "leksong", "leksam", "leksi", "lekha", "lekhok", "lekchet", "lekpaet", "lekkao"]):
        out[n] = chr(0x0E50 + i)
    return out


def parse(text: str) -> dict[str, list[str]]:
    block = re.search(r'xkb_symbols "basic" \{(.*?)\n\};', text, re.S)
    if not block:
        raise SystemExit("no basic block")
    names = thai_by_name()
    keys = {}
    for code, a, b in re.findall(r"key <(\w+)>\s*\{\[\s*([\w]+),\s*([\w]+)\s*\]\}", block.group(1)):
        def ch(sym: str) -> str:
            if sym.startswith("Thai_"):
                k = sym[5:].lower()
                if k not in names:
                    raise SystemExit(f"unknown keysym {sym}")
                return names[k]
            return ASCII[sym]
        keys[code] = [ch(a), ch(b)]
    return keys


def main() -> int:
    src = sys.argv[1] if len(sys.argv) > 1 else XKB
    keys = parse(pathlib.Path(src).read_text())
    rows = []
    for prefix, n in ROWS:
        row = [keys[f"{prefix}{i:02d}"] for i in range(1, n + 1)]
        if prefix == "AC":
            row.append(keys["BKSL"])  # ฃ/ฅ sit on the backslash key, at the end of this row
        rows.append(row)
    out = {"source": f"{src} (xkb_symbols \"basic\"), keysyms matched to Unicode names by pipeline/keyboard.py", "rows": rows}
    (ROOT / "content" / "keyboard-th.json").write_text(json.dumps(out, ensure_ascii=False) + "\n")
    print(" | ".join("".join(k[0] for k in r) for r in rows))
    print(" | ".join("".join(k[1] for k in r) for r in rows))
    return 0


if __name__ == "__main__":
    sys.exit(main())
