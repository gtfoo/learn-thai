import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { type Answer, gradeLesson, isRareLetter, lessonQuestions, type TypeQ, unitItems, unitLessons, UNITS } from "@/lib/lessons";
import { diffThai, looksLatin, normaliseThai, swappedLetter, typedRight } from "@/lib/thai-typing";
import script from "../content/script.json";
import words from "../content/words.enriched.json";
import sentences from "../content/sentences.json";

// Typing Thai (owner, 2026-12-11: "a lesson where the learner is forced to
// type out the Thai character ... a character or a word or sentences"; chose
// the phone's real Thai keyboard, a spelling track and typing in lessons).

const perfect = (id: string, a = 0): Answer[] => lessonQuestions(id, a).flatMap((q): Answer[] =>
  q.kind === "mc" ? [{ qid: q.id, chosen: q.answerId }] : q.kind === "match" ? [{ qid: q.id, wrongKeys: [] }]
  : q.kind === "type" ? [{ qid: q.id, chosen: q.answer }] : q.kind === "tiles" ? [{ qid: q.id, order: q.answer }] : []);
const typeQs = (id: string) => lessonQuestions(id, 0).filter((q): q is TypeQ => q.kind === "type");

describe("comparing typed Thai", () => {
  test("keyboard differences that are not spelling are accepted", () => {
    expect(typedRight("กิ่ง", "กิ่ง")).toBe(true);
    expect(typedRight("ก่ิง", "กิ่ง")).toBe(true); // tone mark typed before the vowel
    expect(typedRight("นํา", "น้ำ".replace("้", ""))).toBe(true); // ํา for ำ
    expect(typedRight(" ไป ไหน ", "ไปไหน")).toBe(true); // spaces
    expect(normaliseThai("ไป​ไหน")).toBe("ไปไหน"); // zero-width space
  });

  test("controls: a different letter, a missing mark or nothing at all is wrong", () => {
    expect(typedRight("คา", "ขา")).toBe(false);
    expect(typedRight("กิง", "กิ่ง")).toBe(false);
    expect(typedRight("", "ขา")).toBe(false);
    expect(typedRight("   ", "ขา")).toBe(false);
  });

  test("the feedback names one swapped letter, or what is missing and extra", () => {
    expect(swappedLetter("คา", "ขา")).toEqual({ typed: "ค", expected: "ข" });
    expect(swappedLetter("ขาว", "ขา")).toBeNull();
    const d = diffThai("กิง", "กิ่ง");
    expect(d.filter((p) => p.kind === "missing").map((p) => p.text).join("")).toBe("่");
    expect(d.filter((p) => p.kind === "extra")).toEqual([]);
    expect(diffThai("ขาว", "ขา").find((p) => p.kind === "extra")?.text).toBe("ว");
  });

  test("Latin letters with no Thai mean the phone is on the English keyboard", () => {
    expect(looksLatin("kaa")).toBe(true);
    expect(looksLatin("ขา")).toBe(false);
    expect(looksLatin("")).toBe(false);
  });
});

describe("the spelling track", () => {
  const spelling = UNITS.filter((u) => u.track === "spelling").map((u) => u.id);

  test("three units: every letter but the rare ones, short first-batch words, and first-batch sentences", () => {
    expect(spelling).toEqual(["t1", "t2", "t3"]);
    expect(unitItems("t1").length).toBe(script.consonants.filter((c) => !c.obsolete && !isRareLetter(c.letter)).length);
    const first = new Set(words.slice(0, 100).map((w) => w.thai));
    for (const it of unitItems("t2")) expect(it.kind === "typeWord" && first.has(it.w.thai)).toBe(true);
    const verified = new Set(sentences.map((s) => s.thai));
    for (const it of unitItems("t3")) expect(it.kind === "typeSentence" && verified.has(it.s.thai) && it.s.words.every((w) => first.has(w))).toBe(true);
    expect(unitItems("t2").length).toBeGreaterThanOrEqual(30);
    expect(unitItems("t3").length).toBeGreaterThanOrEqual(15);
  });

  test("every answer is verified content: a letter, a letter keyword, a seed word or a sentence", () => {
    const letters = new Set(script.consonants.map((c) => c.letter));
    const keywords = new Set(script.tone_examples.filter((e) => e.source === "letter keyword").map((e) => e.thai));
    const seed = new Set(words.map((w) => w.thai));
    const said = new Set(sentences.map((s) => s.thai));
    for (const u of spelling) for (const l of unitLessons(u)) for (const q of typeQs(l.id)) {
      expect(letters.has(q.answer) || keywords.has(q.answer) || seed.has(q.answer) || said.has(q.answer)).toBe(true);
    }
  });

  test("word and sentence lessons copy each item first, then type each from memory", () => {
    for (const u of ["t2", "t3"]) for (const l of unitLessons(u).filter((x) => x.kind === "lesson")) {
      const qs = typeQs(l.id);
      const copies = qs.filter((q) => q.show);
      expect(copies.length).toBe(l.itemKeys.length);
      expect(qs.slice(0, copies.length).every((q) => q.show === q.answer)).toBe(true);
      expect(qs.slice(copies.length).every((q) => !q.show)).toBe(true);
    }
  });

  test("perfect answers pass every spelling lesson, and a test-out asks six from memory", () => {
    for (const u of spelling) for (const l of unitLessons(u)) {
      expect(gradeLesson(l.id, 0, perfect(l.id))).toMatchObject({ passed: true });
      if (l.kind === "check") expect(typeQs(l.id).filter((q) => !q.show).length).toBe(6);
    }
  });

  test("a mistyped letter is missed (so it gets a review card); answers in the other order still count", () => {
    const l = unitLessons("t1")[1];
    const qs = typeQs(l.id);
    const letterQ = qs.find((q) => !q.itemKey.includes(":"))!;
    const wrong = perfect(l.id).map((a) => (a.qid === letterQ.id ? { ...a, chosen: letterQ.answer === "ข" ? "ค" : "ข" } : a));
    expect(gradeLesson(l.id, 0, wrong).missed).toEqual([letterQ.itemKey]);
    // A keyword with a tone mark over a vowel, typed tone-first, is still right.
    const marked = qs.find((q) => /[ิ-ู][่-๋]/.test(q.answer));
    if (marked) {
      const swapped = marked.answer.replace(/([ิ-ู])([่-๋])/, "$2$1");
      const g = gradeLesson(l.id, 0, perfect(l.id).map((a) => (a.qid === marked.id ? { ...a, chosen: swapped } : a)));
      expect(g.right).toBe(g.total);
    }
  });
});

describe("typing inside other lessons", () => {
  test("every consonant lesson types one of its letters; every word lesson types one of its words", () => {
    for (const u of ["u1", "u2", "u3", "u4"]) for (const l of unitLessons(u).filter((x) => x.kind === "lesson")) {
      const qs = typeQs(l.id);
      expect(qs.length).toBe(1);
      expect(l.itemKeys).toContain(qs[0].answer);
    }
    for (const u of UNITS.filter((x) => x.track === "words" && x.topics)) for (const l of unitLessons(u.id).filter((x) => x.kind === "lesson")) {
      const qs = typeQs(l.id);
      expect(qs.length).toBe(1);
      expect(l.itemKeys).toContain(`w:${qs[0].answer}`);
      expect(qs[0].show).toBeUndefined(); // from memory: the intro has just shown it
    }
    // Control: test-outs and vowel lessons do not type.
    expect(typeQs("u1.check").length).toBe(0);
    expect(typeQs("u5.l1").length).toBe(0);
  });
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-typing-"));
let P: typeof import("@/lib/path");
let raw: typeof import("@/lib/db").rawDb;
beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  (await import("@/lib/content")).importWords(undefined, new Date("2026-11-01T00:00:00Z"), {});
  P = await import("@/lib/path");
  P.importLetters();
  raw = (await import("@/lib/db")).rawDb;
});

describe("typing on the server", () => {
  test("the spelling track is open from the start, and its items never enter the letters table", () => {
    expect(P.lessonAvailable("t1.l1")).toBe(true);
    expect(P.lessonAvailable("t2.l1")).toBe(false); // in order, like every track
    expect((raw().prepare("select count(*) n from letters where key like 'k:%' or key like 'kw:%' or key like 'ks:%'").get() as { n: number }).n).toBe(0);
  });

  test("a mistyped letter is logged as a spelling mistake and gets a letter card", () => {
    const l = unitLessons("t1")[1];
    const q = typeQs(l.id).find((x) => !x.itemKey.includes(":"))!;
    const typo = q.answer === "ข" ? "ค" : "ข";
    P.submitLesson(l.id, 0, perfect(l.id).map((a) => (a.qid === q.id ? { ...a, chosen: typo } : a)), new Date("2026-12-11T03:00:00Z"));
    const m = raw().prepare("select item_type, item_key, category, kind, expected, given from mistakes").all();
    expect(m).toEqual([{ item_type: "letter", item_key: q.answer, category: "consonants", kind: "spelling (typed)", expected: q.answer, given: typo }]);
    expect((raw().prepare("select count(*) n from cards c join letters l on l.id = c.item_id where c.item_type = 'letter' and l.key = ?").get(q.answer) as { n: number }).n).toBe(1);
  });
});
