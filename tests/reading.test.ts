import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { type Answer, flipLength, lessonQuestions, type MCQ, unitItems, unitLessons, withTone } from "@/lib/lessons";

// Reading new words (owner, 2026-12-08): unseen words in script only; pick
// how each is said, then hear it. Every wrong choice changes one thing.

const bare = (p: string) => p.normalize("NFD").replace(/\p{M}/gu, "");
const marks = (p: string) => p.normalize("NFD").replace(/[^̀́̂̌]/g, "");
const reads = (): MCQ[] => unitLessons("u11").flatMap((l) => lessonQuestions(l.id, 0)).filter((q): q is MCQ => q.kind === "mc");

describe("romanisation edits", () => {
  test("a tone is moved, not added: one mark, on the first vowel letter", () => {
    expect(withTone("sàng", "rising")).toBe("sǎng");
    expect(withTone("sàng", "mid")).toBe("sang");
    expect(withTone("chɔ́ɔn", "falling")).toBe("chɔ̂ɔn");
  });

  test("vowel length flips a simple vowel and keeps the tone; a diphthong is left alone", () => {
    expect(flipLength("jaan")).toBe("jan");
    expect(flipLength("sàng")).toBe("sàang");
    expect(flipLength("gìiap")).toBeNull();
  });
});

describe("the reading unit", () => {
  test("30 words in a test-out and six lessons, opening with the reading card", () => {
    expect(unitItems("u11")).toHaveLength(30);
    const ls = unitLessons("u11");
    expect(ls.map((l) => l.kind)).toEqual(["check", "lesson", "lesson", "lesson", "lesson", "lesson", "lesson"]);
    expect(lessonQuestions("u11.l1", 0)[0]).toMatchObject({ kind: "concept", topic: "read" });
  });

  test("no sound before the answer, the word's recording after", () => {
    for (const q of reads()) {
      expect(q.prompt.audio).toBeUndefined();
      expect(q.afterAudio).toBeTruthy();
    }
  });

  test("four distinct readings, one right; each wrong one differs by exactly a tone or exactly a vowel length", () => {
    let tone = 0, length = 0;
    for (const q of reads()) {
      const ids = q.options.map((o) => o.id);
      expect(new Set(ids).size).toBe(4);
      expect(ids.filter((i) => i === q.answerId)).toHaveLength(1);
      for (const d of ids.filter((i) => i !== q.answerId)) {
        if (bare(d) === bare(q.answerId)) { tone++; expect(marks(d)).not.toBe(marks(q.answerId)); }
        else { length++; expect(d.length).not.toBe(q.answerId.length); }
      }
    }
    expect(tone).toBeGreaterThan(0); // positive controls: both kinds really occur
    expect(length).toBeGreaterThan(0);
  });
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-read-"));
let P: typeof import("@/lib/path");
let raw: typeof import("@/lib/db").rawDb;
beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  (await import("@/lib/content")).importWords(undefined, new Date("2026-11-01T00:00:00Z"));
  P = await import("@/lib/path");
  P.importLetters();
  raw = (await import("@/lib/db")).rawDb;
});

describe("reading on the server", () => {
  test("locked until the tone units are done (control), then a wrong reading is logged as the thing it got wrong", () => {
    expect(P.lessonAvailable("u11.l1")).toBe(false);
    for (let u = 1; u <= 10; u++) raw().prepare("insert into lesson_progress (lesson_id, attempts, best, last, total, passed) values (?, 1, 6, 6, 6, 1)").run(`u${u}.check`);
    expect(P.lessonAvailable("u11.l1")).toBe(true);
    const qs = lessonQuestions("u11.l1", 0).filter((q): q is MCQ => q.kind === "mc");
    const toneQ = qs.find((q) => q.options.some((o) => o.id !== q.answerId && bare(o.id) === bare(q.answerId)))!;
    const lenQ = qs.find((q) => q !== toneQ && q.options.some((o) => bare(o.id) !== bare(q.answerId)))!;
    const answers: Answer[] = qs.map((q) => ({ qid: q.id, chosen:
      q === toneQ ? q.options.find((o) => o.id !== q.answerId && bare(o.id) === bare(q.answerId))!.id
      : q === lenQ ? q.options.find((o) => bare(o.id) !== bare(q.answerId))!.id : q.answerId }));
    P.submitLesson("u11.l1", 0, answers, new Date("2026-12-08T03:00:00Z"));
    const m = raw().prepare("select item_key, category, kind from mistakes order by id").all() as { item_key: string; category: string; kind: string }[];
    expect(m).toEqual(expect.arrayContaining([
      { item_key: toneQ.itemKey.slice(2), category: "tones", kind: "tone (reading)" },
      { item_key: lenQ.itemKey.slice(2), category: "vowels", kind: "vowel length (reading)" },
    ]));
    expect((raw().prepare("select count(*) n from letters where key like 'r:%'").get() as { n: number }).n).toBe(0);
  });
});
