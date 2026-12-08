import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, test } from "vitest";

// Reviews inside lessons (owner, 2026-12-08): a lesson opens with up to three
// due review cards, asked as the review asks them and graded as real reviews.

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-warm-"));
let W: typeof import("@/lib/warmup");
let ex: typeof import("@/lib/exercise");
let raw: typeof import("@/lib/db").rawDb;
const T = new Date("2026-12-08T03:00:00Z");
beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  (await import("@/lib/content")).importWords(undefined, new Date("2026-11-01T00:00:00Z"), {});
  (await import("@/lib/path")).importLetters();
  W = await import("@/lib/warmup");
  ex = await import("@/lib/exercise");
  raw = (await import("@/lib/db")).rawDb;
});
const card = (thai: string) => raw().prepare("select c.* from cards c join words w on w.id = c.item_id and c.item_type = 'word' where w.thai = ?").get(thai) as { id: number; reps: number; due: number; state: number };

describe("warm-up", () => {
  test("nothing due, no warm-up: new cards are never warm-up cards (control)", () => {
    expect(W.warmup(T)).toEqual([]);
    expect(W.dueNow(T)).toBe(0);
  });

  test("due cards come first, oldest due first, at most three, asked like the review asks them", () => {
    const ws = (raw().prepare("select thai from words order by id limit 5").all() as { thai: string }[]).map((r) => r.thai);
    ws.forEach((t, k) => raw().prepare("update cards set state = 2, reps = 3, due = ? where id = ?").run(T.getTime() - (k + 1) * 3_600_000, card(t).id));
    const w = W.warmup(T);
    expect(w).toHaveLength(3);
    expect(w.map((x) => x.q.itemKey)).toEqual([ws[4], ws[3], ws[2]].map((t) => `w:${t}`));
    expect(W.dueNow(T)).toBe(5);
    // Same seed as the review page: the same options in the same order.
    const c = card(ws[4]);
    const pool = raw().prepare("select english, tags from words").all() as { english: string; tags: string }[];
    const word = raw().prepare("select english, tags from words where thai = ?").get(ws[4]) as { english: string; tags: string };
    const parse = (p: { english: string; tags: string }) => ({ english: p.english, tags: JSON.parse(p.tags) as string[] });
    expect(w[0].q.options.map((o) => o.id)).toEqual(ex.wordOptions(parse(word), pool.map(parse).filter((p) => p.english !== word.english), c.id * 7919 + c.reps));
  });

  test("answering a warm-up card through the review's grader is a real review: the card moves and leaves the warm-up", () => {
    const first = W.warmup(T)[0];
    const before = raw().prepare("select count(*) n from reviews").get() as { n: number };
    ex.gradeWordAnswer(first.cardId, first.q.answerId, 1200, T);
    expect((raw().prepare("select count(*) n from reviews").get() as { n: number }).n).toBe(before.n + 1);
    expect(W.warmup(T).map((x) => x.cardId)).not.toContain(first.cardId);
  });
});
