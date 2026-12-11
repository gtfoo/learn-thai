// Typed Thai: how an answer is compared, and how a wrong one is shown.
// No imports on purpose: the lesson page uses it for instant feedback and the
// server uses it to grade, so both must agree, and an import here could pull
// server code into the page (see the note on src/lib/random.ts in AGENTS.md).

const ABOVE_BELOW = "ัิีึืุู็"; // ั ิ ี ึ ื ุ ู ็
const TONE = "่้๊๋์"; // ่ ้ ๊ ๋ and ์ (thanthakhat)

/**
 * The same text however the keyboard produced it. Thai keyboards differ in
 * ways that are not spelling mistakes:
 * - whitespace and zero-width spaces (Thai writes no spaces between words);
 * - ำ typed as nikhahit + sara aa (ํา), which renders identically;
 * - a tone mark typed before the vowel above or below it (ก่ิ vs กิ่), which
 *   renders identically on most phones. Unicode order is vowel, then tone.
 */
export function normaliseThai(s: string): string {
  let t = s.normalize("NFC").replace(/[\s​‌‍﻿]/g, "");
  t = t.replace(/ํา/g, "ำ");
  t = t.replace(new RegExp(`([${TONE}])([${ABOVE_BELOW}])`, "g"), "$2$1");
  return t;
}

export const typedRight = (typed: string, answer: string) => {
  const t = normaliseThai(typed);
  return t.length > 0 && t === normaliseThai(answer);
};

/** True when the text has Latin letters and no Thai: the phone is still on the English keyboard. */
export const looksLatin = (s: string) => /[a-z]/i.test(s) && !/[฀-๿]/.test(s);

export type DiffPart = { text: string; kind: "same" | "missing" | "extra" };

/**
 * A character diff of what was typed against the answer, for the feedback:
 * "missing" is in the answer but not typed, "extra" was typed but is not in
 * the answer. Longest common subsequence; inputs are a few dozen characters.
 */
export function diffThai(typed: string, answer: string): DiffPart[] {
  const a = [...normaliseThai(typed)];
  const b = [...normaliseThai(answer)];
  const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: DiffPart[] = [];
  const push = (text: string, kind: DiffPart["kind"]) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += text;
    else out.push({ text, kind });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push(a[i], "same"); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) push(a[i++], "extra");
    else push(b[j++], "missing");
  }
  while (i < a.length) push(a[i++], "extra");
  while (j < b.length) push(b[j++], "missing");
  return out;
}

/**
 * One letter typed in place of another (same length, one position differs):
 * the most useful thing to tell a learner, e.g. ค for ข. Null otherwise.
 */
export function swappedLetter(typed: string, answer: string): { typed: string; expected: string } | null {
  const a = [...normaliseThai(typed)];
  const b = [...normaliseThai(answer)];
  if (a.length !== b.length) return null;
  const diff = a.map((ch, k) => (ch === b[k] ? -1 : k)).filter((k) => k >= 0);
  return diff.length === 1 ? { typed: a[diff[0]], expected: b[diff[0]] } : null;
}
