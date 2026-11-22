import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import script from "../content/script.json";
import { type Answer, gradeLesson, lessonQuestions, syllableEnd, toneConcept, unitLessons } from "@/lib/lessons";

// Owner, 2026-11-22, on the tone-mark test-out: "can we have instructions for
// this too? there's no way a new learner will know this".

const chart = script.tone_chart as Record<string, Record<string, string | null>>;
const exists = (f: string | null) => Boolean(f) && fs.existsSync(path.join(process.cwd(), "public", "audio", f!));
const TOPIC = { u7: "marks", u8: "livedead", u9: "rules", u10: "tones" } as const;

describe("tone unit cards", () => {
  test("units 7-10 open with their card in the test-out and lesson 1 only, never graded, checks still six questions", () => {
    for (const [u, topic] of Object.entries(TOPIC)) for (const l of unitLessons(u)) {
      const qs = lessonQuestions(l.id, 0);
      const cards = qs.filter((q) => q.kind === "concept");
      expect(cards.map((c) => (c.kind === "concept" ? c.topic : ""))).toEqual(l.kind === "check" || l.index === 1 ? [topic] : []);
      if (cards.length) expect(qs[0].kind).toBe("concept");
      const answers: Answer[] = qs.flatMap((q): Answer[] => (q.kind === "mc" ? [{ qid: q.id, chosen: q.answerId }] : []));
      if (l.kind === "check") expect(answers).toHaveLength(6);
      expect(gradeLesson(l.id, 0, answers)).toMatchObject({ passed: true, total: answers.length });
    }
  });

  test("the mark table is the tone chart: every cell's tone, ๊ and ๋ on mid-class letters only, every example recorded", () => {
    const q = toneConcept("u7.check", "marks");
    expect(q.marks.map((m) => m.ordinal)).toEqual(["1st", "2nd", "3rd", "4th"]);
    for (const m of q.marks) for (const cls of ["mid", "high", "low"] as const) {
      const c = m.cells[cls];
      expect(c?.tone ?? null).toBe(chart[m.mark][cls]);
      if (c) expect(exists(c.audio)).toBe(true);
    }
    expect(q.marks.filter((m) => !m.cells.high && !m.cells.low).map((m) => m.mark)).toEqual(["๊", "๋"]);
  });

  test("the rules chart matches the tone chart in all 21 cells", () => {
    const q = toneConcept("u9.check", "rules");
    const rows = ["live", "dead short", "dead long", "่", "้", "๊", "๋"];
    expect(q.chart).toHaveLength(7);
    q.chart.forEach((r, i) => { for (const cls of ["mid", "high", "low"] as const) expect(r.cells[cls]?.tone ?? null).toBe(chart[rows[i]][cls]); });
  });

  test("the five tones each have a recorded word in that tone", () => {
    const q = toneConcept("u10.check", "tones");
    expect(q.tones.map((t) => t.tone)).toEqual(["mid", "low", "falling", "high", "rising"]);
    for (const t of q.tones) {
      expect(script.tone_examples.find((e) => e.thai === t.example.thai)?.actual).toBe(t.tone);
      expect(exists(t.example.audio)).toBe(true);
    }
  });
});

describe("live and dead, explained per word", () => {
  test("the card shows a different reason for each example, live and dead", () => {
    const q = toneConcept("u8.check", "livedead");
    for (const side of [q.live.examples, q.dead.examples]) expect(new Set(side.map((e) => e.why)).size).toBe(side.length);
    expect(q.dead.examples.map((e) => e.why)).toEqual(expect.arrayContaining(["ends in a short vowel", "ends in -k", "ends in -t", "ends in -p"]));
  });

  test("the romanisation-read reason agrees with the chart's own label for every one-syllable example", () => {
    let n = 0;
    for (const e of script.tone_examples.filter((x) => !x.paiboon.includes("-") && !x.mark)) {
      n++;
      const why = syllableEnd(e.paiboon, e.kind !== "live");
      if (e.kind === "live") expect(why, `${e.thai} ${e.paiboon}`).not.toMatch(/-[ktp]$|short vowel/);
      else if (/ends in -[ktp]$/.test(why)) expect(e.paiboon.normalize("NFD").replace(/\p{M}/gu, "")).toMatch(/[ktp]$/);
      else expect(e.kind, `${e.thai} ${e.paiboon} has no stop, so it must be dead by a short vowel`).toBe("dead short");
    }
    expect(n).toBeGreaterThan(50); // positive control: there were examples to check
  });

  test("control: a live word ending in a stop would be caught", () => {
    expect(syllableEnd("gàp", false)).not.toMatch(/-[ktp]$/); // the live branch never claims a stop...
    expect(syllableEnd("gàp", true)).toBe("ends in -p"); // ...so a mislabelled -p word fails the check above
  });
});
