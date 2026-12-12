"use client";

import layout from "../../../content/keyboard-th.json";

// The standard Thai (Kedmanee) layout, read from the X keyboard database by
// pipeline/keyboard.py: four rows, each key [unshifted, shifted].
const ROWS = layout.rows as [string, string][][];
const COMBINING = /[ัิ-ฺ็-๎]/;
const label = (ch: string) => (COMBINING.test(ch) ? `◌${ch}` : ch);

/** Where a character is: row, key and whether it needs Shift. Null if it is not on the layout. */
export function findKey(ch: string): { row: number; col: number; shift: boolean } | null {
  for (let r = 0; r < ROWS.length; r++)
    for (let c = 0; c < ROWS[r].length; c++) {
      const k = ROWS[r][c].indexOf(ch);
      if (k >= 0) return { row: r, col: c, shift: k === 1 };
    }
  return null;
}

/** The Thai keyboard with the keys for `targets` highlighted, one map per Shift state needed. */
export function KeyboardMap({ targets }: { targets: string[] }) {
  const found = [...new Set(targets)].map((t) => ({ t, at: findKey(t) })).filter((x) => x.at);
  if (!found.length) return null;
  const planes = [false, true].filter((shift) => found.some((x) => x.at!.shift === shift));
  return (
    <div className="mt-6 space-y-4">
      {planes.map((shift) => {
        const here = found.filter((x) => x.at!.shift === shift);
        return (
          <div key={String(shift)}>
            <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">
              {shift ? <><b>Hold ⇧ Shift</b> for </> : "On the keyboard: "}
              <span lang="th" className="font-[family-name:var(--font-thai)] text-lg">{here.map((x) => label(x.t)).join(" ")}</span>
            </p>
            <div className="space-y-1">
              {ROWS.map((row, r) => (
                <div key={r} className="flex gap-[2px]" style={{ paddingLeft: `${r * 4}px` }}>
                  {row.map((key, c) => {
                    const hit = here.some((x) => x.at!.row === r && x.at!.col === c);
                    return (
                      <span key={c} lang="th"
                        className={`flex h-8 min-w-0 flex-1 items-center justify-center rounded font-[family-name:var(--font-thai)] text-sm ${
                          hit ? "bg-amber-400 font-bold text-zinc-900" : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}>
                        {label(key[shift ? 1 : 0])}
                      </span>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <p className="text-xs text-zinc-500">The standard Thai (Kedmanee) keyboard, which phone Thai keyboards are based on. Edge keys may sit elsewhere on yours.</p>
    </div>
  );
}
