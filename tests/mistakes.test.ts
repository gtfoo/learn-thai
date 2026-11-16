import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, test } from "vitest";

// Phase 4: the mistake log, weak-spot practice, due ordering and stats.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-mis-"));
let M: typeof import("@/lib/mistakes");
let L: typeof import("@/lib/lessons");
let ex: typeof import("@/lib/exercise");
let srs: typeof import("@/lib/srs");
let P: typeof import("@/lib/practice");
let S: typeof import("@/lib/stats");
let raw: typeof import("@/lib/db").rawDb;
const sgt = (iso: string) => new Date(iso + "+08:00");

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  (await import("@/lib/content")).importWords(undefined, new Date("2026-11-01T00:00:00Z"), {});
  (await import("@/lib/path")).importLetters();
  M = await import("@/lib/mistakes");
  L = await import("@/lib/lessons");
  ex = await import("@/lib/exercise");
  srs = await import("@/lib/srs");
  P = await import("@/lib/practice");
  S = await import("@/lib/stats");
  raw = (await import("@/lib/db")).rawDb;
});

const n = (q: string, ...a: unknown[]) => (raw().prepare(q).get(...a) as { n: number }).n;
const wordCard = (thai: string) =>
  raw().prepare("select c.id, c.reps, c.due, c.stability from cards c join words w on w.id = c.item_id where c.item_type = 'word' and w.thai = ?").get(thai) as { id: number; reps: number; due: number; stability: number };
const english = (thai: string) => (raw().prepare("select english from words where thai = ?").get(thai) as { english: string }).english;
const firstWords = (k: number) => (raw().prepare("select thai from words order by id limit ?").all(k) as { thai: string }[]).map((r) => r.thai);

describe("classification", () => {
  test("a vowel answered with its length partner is vowel length, any other wrong vowel is vowel sound", () => {
    const items = ["u5", "u6"].flatMap((u) => L.unitItems(u));
    const it = items.find((i) => i.kind === "vowel" && L.lengthPartner(i.v));
    if (!it || it.kind !== "vowel") throw new Error("fixture: no vowel with a length partner");
    const p = L.lengthPartner(it.v)!;
    const q = { id: "x.sound", itemKey: it.key } as Parameters<typeof M.classifyQuestion>[0];
    expect(M.classifyQuestion(q, L.vowelKey(p))).toEqual({ category: "vowels", kind: "vowel length" });
    const other = items.find((i) => i.key !== it.key && i.key !== L.vowelKey(p))!;
    expect(M.classifyQuestion(q, other.key)).toEqual({ category: "vowels", kind: "vowel sound" });
  });

  test("tone keys are tones, a consonant question takes its kind from the question", () => {
    const q = (id: string, itemKey: string) => ({ id, itemKey }) as Parameters<typeof M.classifyQuestion>[0];
    expect(M.classifyQuestion(q("a.rule", "tr:x"), "y").kind).toBe("tone rule");
    expect(M.classifyQuestion(q("a.b", "tl:x"), "y").category).toBe("tones");
    expect(M.classifyQuestion(q("a.class", "ก"), "y")).toEqual({ category: "consonants", kind: "consonant class" });
  });

  test("tiles: the right tiles in the wrong order is word order; a decoy is wrong word", () => {
    expect(M.classifySentence("tiles", ["ผม", "ไม่", "รู้"], ["ไม่", "ผม", "รู้"]).kind).toBe("word order");
    expect(M.classifySentence("tiles", ["ผม", "ไม่", "รู้"], ["ผม", "ไม่", "กิน"]).kind).toBe("wrong word");
  });
});

describe("the log", () => {
  test("a wrong word answer logs one mistake with what was chosen; a right one logs none", () => {
    const [a, b] = firstWords(2);
    ex.gradeWordAnswer(wordCard(a).id, english(a), 900, sgt("2026-11-10T09:00:00"));
    expect(n("select count(*) n from mistakes")).toBe(0);
    ex.gradeWordAnswer(wordCard(b).id, "not it", 900, sgt("2026-11-10T09:01:00"));
    const rows = raw().prepare("select * from mistakes").all() as { item_key: string; category: string; given: string; expected: string; source: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ item_key: b, category: "words", given: "not it", expected: english(b), source: "review" });
  });
});

describe("practice", () => {
  test("weak spots group by item; practice draws only from them, and never moves the schedule", () => {
    const [, b, c] = firstWords(3);
    ex.gradeWordAnswer(wordCard(c).id, "nope", 900, sgt("2026-11-10T09:02:00"));
    const w = P.weakSpots(sgt("2026-11-10T10:00:00"));
    expect(w.items.map((i) => i.itemKey).sort()).toEqual([b, c].sort());
    expect(w.byCategory.words).toBe(2);
    const set = P.practiceSet(sgt("2026-11-10T10:00:00"));
    expect(set.map((s) => s.itemKey).sort()).toEqual([b, c].sort());

    const before = wordCard(b);
    const reviewsBefore = n("select count(*) n from reviews");
    const q = set.find((s) => s.itemKey === b)!;
    expect(P.gradePractice("word", b, q.seed, "wrong on purpose", sgt("2026-11-10T10:01:00")).correct).toBe(false);
    expect(n("select count(*) n from mistakes where item_key = ? and source = 'practice' and cleared = 0", b)).toBe(1);
    expect(P.gradePractice("word", b, q.seed, q.q.answerId, sgt("2026-11-10T10:02:00")).correct).toBe(true);
    expect(n("select count(*) n from mistakes where item_key = ? and cleared = 0", b)).toBe(0);
    expect(P.weakSpots(sgt("2026-11-10T10:03:00")).items.map((i) => i.itemKey)).toEqual([c]);
    expect(wordCard(b)).toEqual(before); // FSRS untouched
    expect(n("select count(*) n from reviews")).toBe(reviewsBefore);
  });

  test("the grade comes from the regenerated question, not the page", () => {
    const [, , c] = firstWords(3);
    const q = P.practiceQuestion("word", c, 42)!;
    expect(q.answerId).toBe(english(c));
    // Control: a different seed may reorder options but never changes the answer.
    expect(P.practiceQuestion("word", c, 43)!.answerId).toBe(q.answerId);
  });
});

describe("due ordering", () => {
  test("among due cards, one with an open mistake comes first; without it, oldest due does", () => {
    const [x, y] = firstWords(7).slice(5);
    const now = sgt("2026-11-20T09:00:00");
    // Only x and y are due: earlier tests left a missed word due, rightly first.
    raw().prepare("update cards set due = ? where state != 0").run(sgt("2027-01-01T00:00:00").getTime());
    raw().prepare("update cards set state = 2, due = ? where id = ?").run(sgt("2026-11-15T09:00:00").getTime(), wordCard(x).id);
    raw().prepare("update cards set state = 2, due = ? where id = ?").run(sgt("2026-11-16T09:00:00").getTime(), wordCard(y).id);
    const first = () => { const s = srs.session(now).next; return s && s.kind === "word" ? s.word.thai : null; };
    expect(first()).toBe(x); // control: oldest due wins with no mistake on either
    raw().prepare("insert into mistakes (at, source, item_type, item_key, category, kind, cleared) values (?, 'review', 'word', ?, 'words', 'word meaning', 0)").run(now.getTime(), y);
    expect(first()).toBe(y);
    raw().prepare("update mistakes set cleared = 1 where item_key = ?").run(y);
    expect(first()).toBe(x);
  });
});

describe("stats", () => {
  test("reviews land on the learner's day, accuracy counts right over all, categories over 30 days", () => {
    const s = S.stats(sgt("2026-11-10T23:00:00"));
    expect(s.perDay).toHaveLength(14);
    expect(s.perDay.at(-1)).toMatchObject({ day: "2026-11-10", reviews: 3, right: 1 });
    expect(s.perDay.slice(0, -1).every((d) => d.reviews === 0)).toBe(true);
    expect(s.reviews).toBe(3);
    expect(s.accuracy).toBe(33);
    expect(s.byCategory.words).toBeGreaterThanOrEqual(3); // includes the cleared ones: it is history
  });

  test("a review at 23:30 UTC is the next Singapore day (control on the day boundary)", () => {
    const [, , , d] = firstWords(4);
    ex.gradeWordAnswer(wordCard(d).id, english(d), 900, new Date("2026-11-11T23:30:00Z"));
    const s = S.stats(sgt("2026-11-12T12:00:00"));
    expect(s.perDay.find((x) => x.day === "2026-11-12")?.reviews).toBe(1);
    expect(s.perDay.find((x) => x.day === "2026-11-11")?.reviews).toBe(0);
  });

  test("tone confusions pair what was right with what was chosen", () => {
    raw().prepare("insert into mistakes (at, source, item_type, item_key, category, kind, expected, given, cleared) values (?, 'lesson', 'letter', 'tr:x', 'tones', 'tone rule', 'falling', 'high', 0)").run(sgt("2026-11-12T09:00:00").getTime());
    expect(S.stats(sgt("2026-11-12T12:00:00")).confusions).toEqual([{ expected: "falling", given: "high", n: 1 }]);
  });
});
