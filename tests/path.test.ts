import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Rating } from "ts-fsrs";
import { beforeAll, describe, expect, test } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-path-"));
let P: typeof import("@/lib/path");
let L: typeof import("@/lib/lessons");
let srs: typeof import("@/lib/srs");
let raw: typeof import("@/lib/db").rawDb;

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  (await import("@/lib/content")).importWords(undefined, new Date("2026-11-01T00:00:00Z"), {});
  P = await import("@/lib/path");
  L = await import("@/lib/lessons");
  srs = await import("@/lib/srs");
  raw = (await import("@/lib/db")).rawDb;
  P.importLetters();
});

const perfect = (id: string, attempt: number) =>
  L.lessonQuestions(id, attempt).map((q) => (q.kind === "mc" ? { qid: q.id, chosen: q.answerId } : q.kind === "type" ? { qid: q.id, chosen: q.answer } : { qid: q.id, wrongKeys: [] }));
const letterCards = () => (raw().prepare("select count(*) n from cards where item_type = 'letter'").get() as { n: number }).n;

describe("the path", () => {
  test("import holds every verified letter and vowel, and re-importing changes nothing", () => {
    const n = P.importLetters();
    expect(n).toBe(new Set(L.ALL_ITEMS().map((i) => i.key)).size);
    expect(n).toBeGreaterThan(44 + L.unitItems("u5").length + L.unitItems("u6").length); // the tone items too
    expect(P.importLetters()).toBe(n);
    expect((raw().prepare("select count(*) n from letters").get() as { n: number }).n).toBe(n);
  });

  test("only the first unit of each track is open at the start, and its lessons unlock in order", () => {
    const s = P.pathState();
    // Plus the optional extras, which are open any time.
    expect(s.filter((u) => u.available).map((u) => u.id)).toEqual(["u1", "u12", "w1", "w9", "t1"]);
    expect(s.filter((u) => u.available && !["u12", "w9"].includes(u.id)).every((u) => !L.UNITS.find((x) => x.id === u.id)?.optional)).toBe(true);
    const u1 = s[0].lessons;
    expect(u1.map((l) => l.available)).toEqual([true, true, ...u1.slice(2).map(() => false)]);
  });

  test("a locked lesson is refused", () => {
    expect(() => P.submitLesson("u2.l1", 0, [])).toThrow(/locked/);
  });

  test("a stale attempt is refused", () => {
    expect(() => P.submitLesson("u1.l1", 5, perfect("u1.l1", 5))).toThrow(/stale/);
  });

  test("misses become letter cards once and only once, and come back in the daily review", () => {
    const qs = L.lessonQuestions("u1.l1", 0);
    const missedQ = qs.find((q) => q.kind === "mc")! as { id: string; itemKey: string };
    const wrongFirst = perfect("u1.l1", 0).map((a) => (a.qid === missedQ.id ? { qid: a.qid, chosen: "wrong" } : a));
    const r = P.submitLesson("u1.l1", 0, wrongFirst);
    expect(r.missed).toEqual([missedQ.itemKey]);
    expect(r.newCards).toBe(1);
    // Missing the same letter again adds no second card.
    const qs1 = L.lessonQuestions("u1.l1", 1);
    const again = qs1.find((q) => q.kind === "mc" && q.itemKey === missedQ.itemKey)! as { id: string };
    const r2 = P.submitLesson("u1.l1", 1, perfect("u1.l1", 1).map((a) => (a.qid === again.id ? { qid: a.qid, chosen: "wrong" } : a)));
    expect(r2.newCards).toBe(0);
    expect(letterCards()).toBe(1);
    const next = srs.session(new Date()).next;
    expect(next?.kind).toBe("letter");
  });

  test("a letter card is graded on the server: right is Good, wrong is Again with the choice", () => {
    const card = raw().prepare("select c.id, c.reps, l.key from cards c join letters l on l.id = c.item_id where c.item_type = 'letter'").get() as { id: number; reps: number; key: string };
    const q = L.letterReviewQuestion(card.key, card.id * 7919 + card.reps)!;
    expect(P.gradeLetterAnswer(card.id, q.answerId, 900).correct).toBe(true);
    const after = raw().prepare("select reps from cards where id = ?").get(card.id) as { reps: number };
    const q2 = L.letterReviewQuestion(card.key, card.id * 7919 + after.reps)!;
    const wrongId = q2.options.find((o) => o.id !== q2.answerId)!.id;
    expect(P.gradeLetterAnswer(card.id, wrongId, 900).correct).toBe(false);
    expect(raw().prepare("select rating, answer from reviews order by id desc limit 1").get()).toEqual({ rating: Rating.Again, answer: wrongId });
  });

  test("passing the unit check opens the next unit; progress survives a re-import", () => {
    const attempt = P.currentAttempt("u1.check");
    expect(P.submitLesson("u1.check", attempt, perfect("u1.check", attempt)).passed).toBe(true);
    P.importLetters();
    const s = P.pathState();
    expect(s[0]).toMatchObject({ known: true, viaCheck: true });
    expect(s[1].available).toBe(true);
    expect(s[1].lessons[0].available).toBe(true);
    expect(s.find((u) => u.id === "u7")!.available).toBe(false); // the tone units come in step 4
  });
});
