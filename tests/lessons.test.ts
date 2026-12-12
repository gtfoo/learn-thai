import fs from "node:fs";
import path from "node:path";
import script from "../content/script.json";
import { describe, expect, test } from "vitest";
import { type Answer, findLesson, gradeLesson, lengthPartner, lessonQuestions, unitItems, unitLessons, UNITS, vowelKey, vowelSound } from "@/lib/lessons";

describe("units", () => {
  test("the four consonant units cover all 44 letters exactly once, each in its verified class", () => {
    const keys = ["u1", "u2", "u3", "u4"].flatMap((u) => unitItems(u).map((i) => i.key));
    expect(keys).toHaveLength(44);
    expect(new Set(keys).size).toBe(44);
    const cls = (u: string) => new Set(unitItems(u).map((i) => (i.kind === "consonant" ? i.c.class : "?")));
    expect([...cls("u1")]).toEqual(["mid"]);
    expect([...cls("u2")]).toEqual(["high"]);
    expect([...cls("u3")]).toEqual(["low"]);
    expect([...cls("u4")]).toEqual(["low"]);
  });

  test("the vowel units hold every verified vowel form", () => {
    const keys = ["u5", "u6"].flatMap((u) => unitItems(u).map((i) => i.key));
    expect(keys.sort()).toEqual(script.vowels.map((v) => vowelKey(v as never)).sort());
  });

  test("obsolete letters are never asked about", () => {
    for (const u of UNITS) for (const l of unitLessons(u.id)) {
      expect(l.itemKeys).not.toContain("ฃ");
      expect(l.itemKeys).not.toContain("ฅ");
    }
  });

  test("every unit with content starts with a check, then lessons of 3-6 items", () => {
    for (const u of UNITS.filter((x) => !x.comingIn)) {
      const ls = unitLessons(u.id);
      expect(ls[0].kind).toBe("check");
      for (const l of ls.slice(1)) {
        expect(l.itemKeys.length).toBeGreaterThanOrEqual(3);
        expect(l.itemKeys.length).toBeLessThanOrEqual(6);
      }
    }
  });
});

describe("questions", () => {
  test("are deterministic per attempt and change between attempts", () => {
    expect(lessonQuestions("u1.l1", 0)).toEqual(lessonQuestions("u1.l1", 0));
    expect(JSON.stringify(lessonQuestions("u1.l1", 0))).not.toEqual(JSON.stringify(lessonQuestions("u1.l1", 1)));
  });

  test("every multiple-choice question has its answer among distinct options", () => {
    for (const u of UNITS) for (const l of unitLessons(u.id)) for (let a = 0; a < 5; a++)
      for (const q of lessonQuestions(l.id, a)) if (q.kind === "mc") {
        const ids = q.options.map((o) => o.id);
        expect(ids).toContain(q.answerId);
        expect(new Set(ids).size).toBe(ids.length);
        expect(new Set(q.options.map((o) => o.label)).size).toBe(ids.length);
        // Only the genuinely two-way questions may have two options.
        // And the particles' hear drill: the female pair, one tone mark apart.
        const binary = q.id.endsWith(".ld") || q.id.endsWith(".who") || (q.id.startsWith("w9.") && q.id.endsWith(".hear"));
        expect(ids.length).toBeGreaterThanOrEqual(binary ? 2 : 3);
      }
  });

  test("a vowel question always offers its length partner (u vs uu)", () => {
    for (const l of unitLessons("u5")) for (const q of lessonQuestions(l.id, 0)) if (q.kind === "mc") {
      const v = unitItems("u5").find((i) => i.key === q.itemKey);
      const p = v && v.kind === "vowel" ? lengthPartner(v.v) : undefined;
      if (p) expect(q.options.map((o) => o.label)).toContain(vowelSound(p));
    }
  });

  test("a check is six graded questions (a consonant check also opens with the class card)", () => {
    const graded = (id: string, a: number) => lessonQuestions(id, a).filter((q) => q.kind === "mc" || q.kind === "match");
    expect(graded("u1.check", 0)).toHaveLength(6);
    expect(graded("u5.check", 3)).toHaveLength(6);
  });
});

describe("grading", () => {
  const perfect = (id: string, attempt: number) =>
    lessonQuestions(id, attempt).flatMap((q): Answer[] => (q.kind === "mc" ? [{ qid: q.id, chosen: q.answerId }] : q.kind === "match" ? [{ qid: q.id, wrongKeys: [] }] : q.kind === "type" ? [{ qid: q.id, chosen: q.answer }] : []));

  test("all right passes with nothing missed", () => {
    expect(gradeLesson("u1.l1", 2, perfect("u1.l1", 2))).toMatchObject({ passed: true, missed: [] });
  });

  test("answers graded against a different attempt's questions do not pass", () => {
    // The server regenerates from the attempt it holds; stale answers cannot score.
    const r = gradeLesson("u1.l1", 3, perfect("u1.l1", 2));
    expect(r.right).toBeLessThan(r.total);
  });

  test("a wrong answer marks its letter as missed", () => {
    const qs = lessonQuestions("u2.l1", 0);
    const first = qs.find((q) => q.kind === "mc")!;
    const ans = perfect("u2.l1", 0).map((a) => (a.qid === first.id ? { qid: a.qid, chosen: "nope" } : a));
    expect(gradeLesson("u2.l1", 0, ans).missed).toEqual([(first as { itemKey: string }).itemKey]);
  });

  test("a check passes at 5 of 6 and fails at 4 of 6", () => {
    const qs = lessonQuestions("u1.check", 0).filter((q) => q.kind === "mc");
    expect(qs).toHaveLength(6);
    const with_ = (wrong: number) => qs.map((q, i) => ({ qid: q.id, chosen: i < wrong ? "x" : q.answerId }));
    expect(gradeLesson("u1.check", 0, with_(1)).passed).toBe(true);
    expect(gradeLesson("u1.check", 0, with_(2)).passed).toBe(false);
  });

  test("match answers naming letters outside the question are ignored", () => {
    const qs = lessonQuestions("u1.l1", 0);
    const ans = perfect("u1.l1", 0).map((a): Answer => (a.wrongKeys ? { qid: a.qid, wrongKeys: ["ฮ"] } : a));
    expect(gradeLesson("u1.l1", 0, ans)).toMatchObject({ passed: true, missed: [] });
    expect(qs.some((q) => q.kind === "match")).toBe(true);
  });

  test("an unknown lesson is refused", () => {
    expect(findLesson("u99.l1")).toBeNull();
    expect(() => gradeLesson("u99.l1", 0, [])).toThrow();
  });
});

describe("new-letter introductions", () => {
  test("a lesson opens with one intro per letter, in its order (after the class card in lesson 1); a check has none", () => {
    const l = unitLessons("u1")[1];
    const qs = lessonQuestions(l.id, 0).filter((q) => q.kind !== "concept");
    const intros = qs.filter((q) => q.kind === "intro");
    expect(intros.map((q) => q.itemKey)).toEqual(l.itemKeys);
    expect(qs.slice(0, intros.length).every((q) => q.kind === "intro")).toBe(true);
    expect(lessonQuestions("u1.check", 0).some((q) => q.kind === "intro")).toBe(false);
  });

  test("intros are never graded: perfect answers to the questions alone pass, and the total excludes them", () => {
    const qs = lessonQuestions("u1.l1", 0);
    const answers: Answer[] = qs.flatMap((q): Answer[] =>
      q.kind === "mc" ? [{ qid: q.id, chosen: q.answerId }] : q.kind === "match" ? [{ qid: q.id, wrongKeys: [] }] : q.kind === "type" ? [{ qid: q.id, chosen: q.answer }] : [],
    );
    const r = gradeLesson("u1.l1", 0, answers);
    expect(r).toMatchObject({ passed: true, missed: [] });
    expect(r.total).toBe(qs.filter((q) => q.kind === "mc" || q.kind === "match" || q.kind === "type").length);
  });

  test("every consonant intro carries the recording of its name, and the file exists", () => {
    for (const u of ["u1", "u2", "u3", "u4"]) for (const l of unitLessons(u).filter((x) => x.kind === "lesson"))
      for (const q of lessonQuestions(l.id, 0)) if (q.kind === "intro") {
        expect(q.audio).toBeTruthy();
        expect(fs.existsSync(path.join(process.cwd(), "public", "audio", q.audio!))).toBe(true);
        expect(q.paiboon).toMatch(/\S+ \S+/); // gɔɔ gài: the sound and the keyword
      }
  });

  test("beginner audio: listen before answering, but never hear the answer itself", () => {
    // Owner, 2026-11-16: "treat me like a beginner, so i want to listen before i answer".
    const exists = (f: string) => fs.existsSync(path.join(process.cwd(), "public", "audio", f));
    let name = 0, hear = 0, other = 0;
    for (const u of ["u1", "u2", "u3", "u4"]) for (const l of unitLessons(u)) for (const q of lessonQuestions(l.id, 0)) {
      if (q.kind !== "mc") continue;
      if (q.id.endsWith(".name")) {
        name++;
        expect(q.prompt.audio).toBeFalsy(); // the letter's own name would be the answer
        for (const o of q.options) expect(o.audio && exists(o.audio)).toBeTruthy();
      } else if (q.id.endsWith(".hear")) {
        hear++;
        expect(q.prompt.audio).toBeTruthy();
        for (const o of q.options) expect(o.audio).toBeFalsy(); // or it is sound-matching, not reading
      } else {
        other++;
        expect(q.prompt.audio && exists(q.prompt.audio)).toBeTruthy();
      }
    }
    expect(name > 0 && hear > 0 && other > 0).toBe(true); // all three kinds were actually seen
  });
});
