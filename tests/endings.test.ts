import { describe, expect, test } from "vitest";
import script from "../content/script.json";
import wiki from "../content/wiktionary-paiboon.json";
import { ENDING_GROUPS, endExample, endingsConcept, finalReason, gradeLesson, lessonQuestions, unitLessons, type Answer } from "@/lib/lessons";

// Owner, 2026-11-20, about ศ: "why is this ending with -t? i dont see any t.
// if it's something logical, can we also share this in the lessons?"

const C = (l: string) => script.consonants.find((c) => c.letter === l)!;
const bare = (p: string) => p.normalize("NFD").replace(/\p{M}/gu, "");
const live = script.consonants.filter((c) => !c.obsolete);

describe("ending groups", () => {
  test("every letter that can end a syllable is in exactly one group, the one its table entry names", () => {
    const all = ENDING_GROUPS.flatMap((g) => g.letters);
    expect(new Set(all).size).toBe(all.length);
    expect(all.sort()).toEqual(live.filter((c) => c.finals.length).map((c) => c.letter).sort());
    for (const g of ENDING_GROUPS) for (const l of g.letters) expect(C(l).finals[0]).toBe(g.sound);
  });

  test("ศ is in the -t group with ด, ต, ส and จ", () => {
    const t = ENDING_GROUPS.find((g) => g.sound === "t")!;
    for (const l of ["ศ", "ด", "ต", "ส", "จ"]) expect(t.letters).toContain(l);
    expect(t.starts).toEqual(expect.arrayContaining(["s", "ch", "j", "d"]));
  });

  test("each group's example word ends in one of its letters and sounds its ending", () => {
    for (const g of endingsConcept("u1.l1").groups) {
      expect(g.example).not.toBeNull();
      const e = g.example!;
      expect(g.letters).toContain([...e.thai].pop());
      const spelt = ({ y: "i", w: "o" } as Record<string, string>)[g.sound] ?? g.sound;
      expect(bare(e.paiboon).split("-").pop()!.endsWith(spelt)).toBe(true);
      expect(e.audio).toBeTruthy();
    }
  });
});

describe("ศ explained", () => {
  test("the reason shows a verified word ending in ศ said with -t, an everyday seed word first, and the group", () => {
    const r = finalReason(C("ศ"));
    expect(r).toContain("ends one as -t (อากาศ aa-gàat)"); // batch 2's "weather" outranks the Wiktionary-only ประเทศ
    expect(r).toMatch(/one of \d+ letters that all end as -t/);
    expect((wiki as unknown as Record<string, { rows: string[] }>)["ประเทศ"].rows[0]).toContain("bprà-têet");
  });

  test("control: a word is never offered as an ending example unless it ends in that letter", () => {
    for (const c of live.filter((x) => x.finals.length)) {
      const e = endExample(c);
      if (e) expect(e.thai.endsWith(c.letter)).toBe(true);
    }
    expect(endExample(C("ศ"))?.thai).toBe("อากาศ");
  });
});

describe("the endings card in lessons", () => {
  test("consonant test-outs and lesson 1 show class then endings, and neither is graded", () => {
    for (const u of ["u1", "u2", "u3", "u4"]) for (const l of unitLessons(u)) {
      const qs = lessonQuestions(l.id, 0);
      const topics = qs.filter((q) => q.kind === "concept").map((q) => (q.kind === "concept" ? q.topic : ""));
      expect(topics).toEqual(l.kind === "check" || l.index === 1 ? ["class", "endings"] : []);
      const answers: Answer[] = qs.flatMap((x): Answer[] => (x.kind === "mc" ? [{ qid: x.id, chosen: x.answerId }] : x.kind === "match" ? [{ qid: x.id, wrongKeys: [] }] : x.kind === "type" ? [{ qid: x.id, chosen: x.answer }] : []));
      expect(gradeLesson(l.id, 0, answers)).toMatchObject({ passed: true, total: answers.length });
    }
  });
});
