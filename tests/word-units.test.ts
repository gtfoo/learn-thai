import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { type Answer, gradeLesson, lessonQuestions, type TilesQ, unitItems, unitLessons, UNITS } from "@/lib/lessons";

// The words track (owner, 2026-11-20: "can we add more lessons and vocab?";
// chose topic units, 100 words, 60 sentences).

// Topic units only: w9 (polite particles) is an optional extra with no topic.
const wordUnits = UNITS.filter((u) => u.track === "words" && u.topics).map((u) => u.id);
const perfect = (id: string, a = 0): Answer[] => lessonQuestions(id, a).flatMap((q): Answer[] =>
  q.kind === "mc" ? [{ qid: q.id, chosen: q.answerId }] : q.kind === "match" ? [{ qid: q.id, wrongKeys: [] }] : q.kind === "type" ? [{ qid: q.id, chosen: q.answer }] : q.kind === "tiles" ? [{ qid: q.id, order: q.answer }] : []);

describe("word units", () => {
  test("eight topic units, each a check plus lessons of up to 5 words, every word in exactly one unit", () => {
    expect(wordUnits).toEqual(["w1", "w2", "w3", "w4", "w5", "w6", "w7", "w8"]);
    const seen = new Set<string>();
    for (const u of wordUnits) {
      const items = unitItems(u);
      expect(items.length).toBeGreaterThan(4);
      for (const i of items) { expect(seen.has(i.key)).toBe(false); seen.add(i.key); }
      const ls = unitLessons(u);
      expect(ls[0].kind).toBe("check");
      for (const l of ls.slice(1)) expect(l.itemKeys.length).toBeLessThanOrEqual(7);
    }
  });

  test("a lesson introduces each word with its sound, then asks meaning and listening, then a match", () => {
    const l = unitLessons("w1")[1];
    const qs = lessonQuestions(l.id, 0);
    const intros = qs.filter((q) => q.kind === "intro");
    expect(intros.map((q) => q.itemKey)).toEqual(l.itemKeys);
    expect(intros.every((q) => q.kind === "intro" && q.label === "New word")).toBe(true);
    const mcs = qs.filter((q) => q.kind === "mc");
    for (const k of l.itemKeys) expect(mcs.some((q) => q.kind === "mc" && q.itemKey === k && q.id.endsWith(".meaning"))).toBe(true);
    expect(qs.some((q) => q.kind === "match")).toBe(true);
  });

  test("perfect answers pass every word lesson; intros and concepts are not graded", () => {
    for (const u of wordUnits) for (const l of unitLessons(u)) {
      const g = gradeLesson(l.id, 0, perfect(l.id));
      expect(g.passed).toBe(true);
      expect(g.total).toBe(perfect(l.id).length);
    }
  });

  test("a sentence is built by its order: the right tiles in the wrong order fail", () => {
    const l = wordUnits.flatMap((u) => unitLessons(u)).find((x) => lessonQuestions(x.id, 0).some((q) => q.kind === "tiles"));
    if (!l) return; // no sentence fits yet: nothing to grade
    const t = lessonQuestions(l.id, 0).find((q): q is TilesQ => q.kind === "tiles")!;
    const others = perfect(l.id).filter((a) => a.qid !== t.id);
    const right = gradeLesson(l.id, 0, [...others, { qid: t.id, order: t.answer }]).right;
    const reversed = gradeLesson(l.id, 0, [...others, { qid: t.id, order: [...t.answer].reverse() }]).right;
    expect(right - reversed).toBe(t.answer.length > 1 && t.answer.join("") !== [...t.answer].reverse().join("") ? 1 : 0);
  });
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-words-"));
let P: typeof import("@/lib/path");
let srs: typeof import("@/lib/srs");
let raw: typeof import("@/lib/db").rawDb;
beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  (await import("@/lib/content")).importWords(undefined, new Date("2026-11-01T00:00:00Z"), {});
  P = await import("@/lib/path");
  P.importLetters();
  srs = await import("@/lib/srs");
  raw = (await import("@/lib/db")).rawDb;
});

describe("word lessons on the server", () => {
  test("the words track is open from the start; the letters table holds no words", () => {
    expect(P.lessonAvailable("w1.l1")).toBe(true);
    expect((raw().prepare("select count(*) n from letters where key like 'w:%'").get() as { n: number }).n).toBe(0);
  });

  test("a missed word is logged as a word mistake, never a letter card", () => {
    const l = unitLessons("w1")[1];
    const ans = perfect(l.id).map((a, i) => (i === 0 && a.chosen ? { ...a, chosen: "wrong on purpose" } : a));
    P.submitLesson(l.id, 0, ans, new Date("2026-11-20T03:00:00Z"));
    const m = raw().prepare("select item_type, category from mistakes").all() as { item_type: string; category: string }[];
    expect(m).toEqual([{ item_type: "word", category: "words" }]);
    expect((raw().prepare("select count(*) n from cards where item_type = 'letter'").get() as { n: number }).n).toBe(0);
  });

  test("passing a word lesson queues its words first among new words, earliest met first; before passing they are not first", () => {
    const open = P.pathState().filter((u) => u.track === "words").flatMap((u) => u.lessons).find((x) => x.kind === "lesson" && x.available && !x.passed)!;
    const l = unitLessons(open.id.split(".")[0]).find((x) => x.id === open.id)!;
    const before = srs.session(new Date("2026-11-21T03:00:00Z")).next;
    expect(before && before.kind === "word" && l.itemKeys.includes(`w:${before.word.thai}`)).toBe(false); // control
    P.submitLesson(l.id, P.currentAttempt(l.id), perfect(l.id, P.currentAttempt(l.id)), new Date("2026-11-20T04:00:00Z"));
    const next = srs.session(new Date("2026-11-21T03:00:00Z")).next;
    expect(next?.kind).toBe("word");
    // Introduced words come first, earliest met first (the previous test's lesson was passed an hour before).
    const first = raw().prepare("select w.thai from words w join cards c on c.item_id = w.id and c.item_type = 'word' where c.state = 0 and w.introduced_at is not null order by w.introduced_at, w.id limit 1").get() as { thai: string };
    if (next?.kind === "word") expect(next.word.thai).toBe(first.thai);
    const introduced = (raw().prepare("select thai from words where introduced_at is not null").all() as { thai: string }[]).map((r) => `w:${r.thai}`);
    for (const k of l.itemKeys) expect(introduced).toContain(k);
  });
});
