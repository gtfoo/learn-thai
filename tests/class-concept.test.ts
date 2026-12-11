import { describe, expect, test } from "vitest";
import script from "../content/script.json";
import { type Answer, type ConceptQ, classConcept, classReason, gradeLesson, lessonQuestions, UNITS, unitItems, unitLessons } from "@/lib/lessons";

// Consonant class, explained (owner, 2026-11-18: "it's unclear to a learner,
// and its importance"). Every fact on the card must come from the verified
// tone chart, so it is checked against the chart's own table here.

const C = (l: string) => script.consonants.find((c) => c.letter === l)!;
const chart = script.tone_chart as Record<string, Record<string, string | null>>;

describe("the class card", () => {
  const q = classConcept("u1.check");

  test("each example's tone is the tone chart's cell for its class and mark", () => {
    for (const cls of ["mid", "high", "low"] as const) {
      expect(q.rows[0].cells[cls].tone).toBe(chart.live[cls]);
      expect(q.rows[1].cells[cls].tone).toBe(chart["่"][cls]);
    }
    // Positive control: the table actually shows a difference between classes.
    expect(new Set(Object.values(q.rows[0].cells).map((c) => c.tone)).size).toBeGreaterThan(1);
  });

  test("no example hides its class behind a silent leading ห or อ (control: ใหญ่ is in the pool and is not chosen)", () => {
    const shown = q.rows.flatMap((r) => Object.values(r.cells).map((c) => c.thai));
    expect(script.tone_examples.some((e) => e.thai === "ใหญ่" && e.class === "high" && e.mark === "\u0e48")).toBe(true);
    expect(shown).not.toContain("ใหญ่");
    expect(shown.some((t) => /^[เแโใไ]?ห[งญนมยรลว]|^อย/.test(t))).toBe(false);
  });

  test("9 mid, 11 high, 24 low, from the letter table", () => {
    expect(q.letters.mid).toHaveLength(9);
    expect(q.letters.high).toHaveLength(11);
    expect(q.letters.low).toBe(24);
    expect(q.letters.high).toContain("ศ");
  });

  test("the rhymes' left-out letters carry their table sound", () => {
    const high = q.rhymes.find((r) => r.cls === "high")!;
    expect(high.rest.find((r) => r.letter === "ศ")).toEqual({ letter: "ศ", sound: "s", obsolete: false });
    expect(high.rest.find((r) => r.letter === "ฃ")?.obsolete).toBe(true);
  });
});

describe("the reason after a class answer", () => {
  test("ศ: its name syllable is rising, and low-class ซ makes the same sound with a mid tone", () => {
    const r = classReason(C("ศ"));
    expect(r).toContain("ศ is high class, so ศอ is sɔ̌ɔ, rising tone.");
    expect(r).toContain("low class: ซอ sɔɔ, mid");
  });

  test("control: a mid letter with no same-sound twin gets no twin line", () => {
    expect(classReason(C("ก"))).toBe("ก is mid class, so กอ is gɔɔ, mid tone.");
  });

  test("every non-obsolete letter has a reason built from its verified name syllable", () => {
    for (const c of script.consonants.filter((x) => !x.obsolete)) expect(classReason(c)).toMatch(/, so .+อ is .+ tone\./);
  });
});

describe("where the card appears, and that it is never graded", () => {
  const consonantUnits = UNITS.filter((u) => unitItems(u.id).every((i) => i.kind === "consonant")).map((u) => u.id);
  test("consonant units open with it in the test-out and lesson 1, and nowhere else", () => {
    expect(consonantUnits.length).toBe(4);
    for (const u of consonantUnits) {
      for (const l of unitLessons(u)) {
        const first = lessonQuestions(l.id, 0)[0];
        expect(first.kind === "concept").toBe(l.kind === "check" || l.index === 1);
      }
    }
    // Control: a vowel unit never shows the class card (it has its own).
    const vowelUnit = UNITS.find((u) => unitItems(u.id).some((i) => i.kind === "vowel"))!;
    for (const l of unitLessons(vowelUnit.id)) expect(lessonQuestions(l.id, 0).some((x) => x.kind === "concept" && x.topic === "class")).toBe(false);
  });

  test("answering every real question right passes; the card is not counted", () => {
    for (const id of ["u2.check", "u2.l1"]) {
      const qs = lessonQuestions(id, 0);
      const answers: Answer[] = qs.flatMap((q): Answer[] => (q.kind === "mc" ? [{ qid: q.id, chosen: q.answerId }] : q.kind === "match" ? [{ qid: q.id, wrongKeys: [] }] : q.kind === "type" ? [{ qid: q.id, chosen: q.answer }] : []));
      const g = gradeLesson(id, 0, answers);
      expect(g.total).toBe(qs.filter((q) => q.kind === "mc" || q.kind === "match" || q.kind === "type").length);
      expect(g.passed).toBe(true);
      expect(qs.some((q): q is ConceptQ => q.kind === "concept")).toBe(true);
    }
  });
});

describe("recordings on the card", () => {
  const q = classConcept("u1.check");
  test("every table example and every rhyme word that is not held has a recording; held ones never do", async () => {
    const held = (await import("../content/audio-held.json")).default as Record<string, string>;
    for (const r of q.rows) for (const c of Object.values(r.cells)) expect(Boolean(c.audio)).toBe(!held[c.thai]);
    for (const r of q.rhymes) for (const w of r.words) expect(Boolean(w.audio)).toBe(!held[w.thai]);
    // Control: the held list is not empty, so "held means silent" is a live rule.
    expect(Object.keys(held).filter((k) => !k.startsWith("_")).length).toBeGreaterThan(0);
  });

  test("both rhymes play whole, and every rhyme word has its own sound (ผี cut from the rhyme, where it rises)", () => {
    for (const r of q.rhymes) {
      expect(r.line).toBeTruthy();
      expect(r.words.every((w) => w.audio)).toBe(true);
    }
    expect(q.rhymes.find((r) => r.cls === "high")!.words[0].audio).toMatch(/\.wav$/);
  });

  test("the tone mark is shown on a dotted circle, not floating", () => {
    expect(q.rows[1].label.startsWith("with ◌่")).toBe(true);
  });
});
