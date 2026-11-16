// Say-it scoring (build plan Phase 5: "record-and-transcribe exercises with a
// lenient fuzzy match, using browser speech recognition"). Pure, no imports:
// the page shows the result at once, and the server recomputes it from the
// recogniser's alternatives before anything is saved.

import type { Strictness } from "./pitch";

// A recogniser writes numbers as digits, so หนึ่ง may come back as "1".
const DIGITS: Record<string, string> = {
  "0": "ศูนย์", "1": "หนึ่ง", "2": "สอง", "3": "สาม", "4": "สี่", "5": "ห้า", "6": "หก", "7": "เจ็ด", "8": "แปด", "9": "เก้า", "10": "สิบ",
};
const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
// Polite particles follow the SPEAKER's gender (ครับ / ค่ะ, คะ). The learner
// repeating Malee's line says their own particle, which is right, not wrong.
const PARTICLES = /(ครับ|ค่ะ|คะ|คับ)$/;

export function normalise(s: string): string {
  let t = s.replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d)));
  t = t.replace(/\d+/g, (n) => DIGITS[n] ?? n);
  t = t.replace(/[\s.,!?'"“”‘’。、…ฯ]/g, "");
  return t.replace(PARTICLES, "");
}

export function levenshtein(a: string, b: string): number {
  const A = [...a], B = [...b];
  let prev = Array.from({ length: B.length + 1 }, (_, i) => i);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[B.length];
}

export function similarity(heard: string, target: string): number {
  const h = normalise(heard), t = normalise(target);
  if (!t) return 0;
  return Math.max(0, 1 - levenshtein(h, t) / Math.max([...h].length, [...t].length));
}

export const SAY_PASS: Record<Strictness, number> = { relaxed: 0.6, normal: 0.75, strict: 0.9 };

export type SayScore = { heard: string; similarity: number; passed: boolean };

/** The best of the recogniser's alternatives, against the target. */
export function scoreSay(alternatives: string[], target: string, strictness: Strictness): SayScore {
  const best = alternatives
    .filter((a) => typeof a === "string")
    .slice(0, 10)
    .map((a) => ({ heard: a.slice(0, 200), similarity: similarity(a, target) }))
    .reduce((m, x) => (x.similarity > m.similarity ? x : m), { heard: "", similarity: 0 });
  return { ...best, similarity: +best.similarity.toFixed(2), passed: best.similarity >= SAY_PASS[strictness] };
}
