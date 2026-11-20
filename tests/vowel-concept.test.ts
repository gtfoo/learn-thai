import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import script from "../content/script.json";
import { gradeLesson, heardIn, lessonQuestions, lengthPartner, UNITS, unitItems, unitLessons, vowelConcept, type Answer } from "@/lib/lessons";

// Owner, 2026-11-20: "for vowels lessons, there's no instructions, no sound,
// it's simply a guessing game".

const exists = (f: string | null) => Boolean(f) && fs.existsSync(path.join(process.cwd(), "public", "audio", f!));
const vowelUnits = UNITS.filter((u) => unitItems(u.id).every((i) => i.kind === "vowel")).map((u) => u.id);

describe("the vowel card", () => {
  const q = vowelConcept("u5.check");

  test("each placement example is a real vowel of that shape, heard in a recorded word", () => {
    const where: Record<string, RegExp> = { "after the consonant": /^◌\S$/, "before it": /^[เแโ]◌$/, "above it": /^◌[ิ-ื]$/, "below it": /^◌[ุู]$/, "around it": /^เ◌.+$/ };
    expect(q.places).toHaveLength(5);
    for (const p of q.places) {
      expect(p.form).toMatch(where[p.where]);
      expect(exists(p.example.audio)).toBe(true);
    }
  });

  test("short and long are length partners, the long one written double", () => {
    expect(q.length.long.sound).toBe(q.length.short.sound.repeat(2));
    const short = script.vowels.find((v) => v.forms[0] === q.length.short.form)!;
    expect(lengthPartner(short as never)?.forms[0]).toBe(q.length.long.form);
  });

  test("each special letter is in its vowel's sound and in its example word's romanisation", () => {
    expect(q.letters.map((l) => l.letter).sort()).toEqual(["ɔ", "ə", "ɛ", "ʉ"].sort());
    for (const l of q.letters) {
      expect(l.sound).toContain(l.letter);
      expect(l.example.paiboon.normalize("NFD")).toContain(l.letter);
      expect(exists(l.example.audio)).toBe(true);
    }
  });

  test("everyday words first: ◌อ is heard in ขอ, not the bare syllable กอ", () => {
    expect(q.letters.find((l) => l.letter === "ɔ")!.example.thai).toBe("ขอ");
  });
});

describe("vowel lessons have instructions and sound", () => {
  test("both vowel units open with the card in the test-out and lesson 1, and it is never graded", () => {
    expect(vowelUnits.length).toBe(2);
    for (const u of vowelUnits) for (const l of unitLessons(u)) {
      const qs = lessonQuestions(l.id, 0);
      expect(qs[0].kind === "concept" && qs[0].topic === "vowels").toBe(l.kind === "check" || l.index === 1);
      const answers: Answer[] = qs.flatMap((x): Answer[] => (x.kind === "mc" ? [{ qid: x.id, chosen: x.answerId }] : x.kind === "match" ? [{ qid: x.id, wrongKeys: [] }] : []));
      expect(gradeLesson(l.id, 0, answers)).toMatchObject({ passed: true, total: answers.length });
    }
  });

  test("every vowel question plays a word with that vowel, names it, and every option can be heard", () => {
    let n = 0;
    for (const u of vowelUnits) for (const l of unitLessons(u)) for (const x of lessonQuestions(l.id, 0)) {
      if (x.kind !== "mc") continue;
      n++;
      const v = script.vowels.find((y) => `v:${y.forms[0]}:${y.length}` === x.itemKey)!;
      const heard = heardIn(v as never)!;
      expect(x.prompt.audio).toBe(heard.audio);
      expect(x.prompt.hint).toBe(`Hear it in ${heard.thai}`);
      expect(exists(x.prompt.audio ?? null)).toBe(true);
      expect(x.options.every((o) => exists(o.audio ?? null))).toBe(true);
    }
    expect(n).toBeGreaterThan(10); // positive control: there were questions to check
  });

  test("a vowel's intro names the word it plays", () => {
    for (const u of vowelUnits) for (const l of unitLessons(u).filter((x) => x.kind === "lesson")) for (const x of lessonQuestions(l.id, 0)) {
      if (x.kind !== "intro") continue;
      const v = script.vowels.find((y) => `v:${y.forms[0]}:${y.length}` === x.itemKey)!;
      const heard = heardIn(v as never)!;
      expect(x.audio).toBe(heard.audio);
      expect(x.facts.some((f) => f.includes(heard.thai))).toBe(true);
    }
  });

});
