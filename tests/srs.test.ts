import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Rating, State } from "ts-fsrs";
import { beforeAll, describe, expect, test } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-srs-"));
let srs: typeof import("@/lib/srs");
let raw: typeof import("@/lib/db").rawDb;

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  (await import("@/lib/content")).importWords(undefined, new Date("2026-11-01T00:00:00Z"), {});
  srs = await import("@/lib/srs");
  raw = (await import("@/lib/db")).rawDb;
});

const count = (sql: string) => (raw().prepare(sql).get() as { n: number }).n;
const sgt = (iso: string) => new Date(iso + "+08:00");

describe("dayStart, Asia/Singapore", () => {
  test("one minute before midnight belongs to that day", () => {
    expect(srs.dayStart(sgt("2026-11-12T23:59:00"), "Asia/Singapore").toISOString()).toBe("2026-11-11T16:00:00.000Z");
  });
  test("midnight starts the next day", () => {
    expect(srs.dayStart(sgt("2026-11-13T00:00:00"), "Asia/Singapore").toISOString()).toBe("2026-11-12T16:00:00.000Z");
  });
  test("a zone with DST still lands on local midnight", () => {
    expect(srs.dayStart(new Date("2026-07-01T12:00:00Z"), "Europe/London").toISOString()).toBe("2026-06-30T23:00:00.000Z");
  });
});

describe("the daily session", () => {
  test("a fresh deck offers the first word as a new card, NEW_PER_DAY new for the day", () => {
    const s = srs.session(sgt("2026-11-12T08:00:00"));
    expect(s.next?.kind === "word" && s.next.word.thai).toBe("สวัสดี");
    expect([s.due, s.newLeft]).toEqual([0, srs.NEW_PER_DAY]);
  });

  test("new cards stop at the daily cap, and the cap resets at SGT midnight, not UTC", () => {
    let t = sgt("2026-11-12T23:00:00").getTime();
    for (let i = 0; i < srs.NEW_PER_DAY; i++) {
      const s = srs.session(new Date(t));
      expect(s.next?.card.state).toBe(State.New);
      srs.grade(s.next!.card.id, Rating.Easy, 1500, new Date(t));
      t += 60_000; // the last one lands at 23:09
    }
    expect(srs.session(sgt("2026-11-12T23:30:00")).newLeft).toBe(0);
    // 00:05 SGT is still 16:05 UTC on the 12th: a UTC day would not have reset.
    expect(srs.session(sgt("2026-11-13T00:05:00")).newLeft).toBe(srs.NEW_PER_DAY);
  });

  test("a card that is due comes before any new card", () => {
    const now = sgt("2026-11-14T09:00:00");
    const s0 = srs.session(now);
    const id = s0.next!.card.id;
    srs.grade(id, Rating.Again, 2000, now); // back in ~1 minute
    const later = srs.session(new Date(now.getTime() + 5 * 60_000));
    expect(later.next?.card.id).toBe(id);
    expect(later.due).toBeGreaterThanOrEqual(1);
  });
});

describe("grade", () => {
  test("logs one review and moves the word from new to learning", () => {
    const now = sgt("2026-11-20T09:00:00");
    // Explicitly a never-reviewed card: session() would rightly offer the
    // card an earlier test rated Again, which is due and already Learning.
    const card = raw().prepare("select id from cards where state = 0 and item_id < 99999 order by id limit 1").get() as { id: number };
    const before = count("select count(*) as n from reviews");
    expect(srs.grade(card.id, Rating.Good, 900, now).status).toBe("learning");
    expect(count("select count(*) as n from reviews")).toBe(before + 1);
    const rev = raw().prepare("select state, response_ms from reviews order by id desc limit 1").get();
    expect(rev).toEqual({ state: State.New, response_ms: 900 });
  });

  test("a failure partway through leaves no half-written review and an untouched card", () => {
    // A card whose word does not exist fails AFTER the card update and review
    // insert, so only a real transaction can undo them.
    raw()
      .prepare(
        `insert into cards (item_type, item_id, direction, due, stability, difficulty, scheduled_days, learning_steps, reps, lapses, state)
         values ('word', 99999, 'recognise', 0, 0, 0, 0, 0, 0, 0, 0)`,
      )
      .run();
    const id = (raw().prepare("select id from cards where item_id = 99999").get() as { id: number }).id;
    const reviewsBefore = count("select count(*) as n from reviews");
    expect(() => srs.grade(id, Rating.Good, 100, new Date())).toThrow(/no word/);
    expect(count("select count(*) as n from reviews")).toBe(reviewsBefore);
    expect(raw().prepare("select reps, state from cards where id = ?").get(id)).toEqual({ reps: 0, state: 0 });
  });

  test("refuses a rating outside Again..Easy", () => {
    expect(() => srs.grade(1, 0 as never, null)).toThrow(/bad rating/);
  });
});

describe("promotion to known", () => {
  test.each([
    [8, [3, 3, 3], true],
    [6.9, [3, 3, 3], false], // not stable enough
    [20, [3, 1, 3], false], // an Again in the last three
    [20, [3, 3], false], // too few reviews
    [20, [4, 3, 3, 1], true], // the Again is older than the last three
  ])("stability %s, ratings %j -> %s", (stability, ratings, known) => {
    expect(srs.isKnown(stability, ratings)).toBe(known);
  });
});

describe("sittings (2026-12-11: the day's review in rounds)", () => {
  test("defaults: five new words, three new sentences, rounds of fifteen", () => {
    expect([srs.NEW_PER_DAY, srs.NEW_SENTENCES_PER_DAY, srs.SITTING]).toEqual([5, 3, 15]);
  });

  test("answeredSince counts only answers at or after the sitting's start", () => {
    const start = sgt("2026-11-20T10:00:00");
    const before = srs.answeredSince(start);
    // Control: an answer before the start must not count.
    const s0 = srs.session(new Date(start.getTime() - 60_000));
    srs.grade(s0.next!.card.id, Rating.Good, 1500, new Date(start.getTime() - 60_000));
    expect(srs.answeredSince(start)).toBe(before);
    let t = start.getTime();
    for (let i = 0; i < 3; i++) {
      const s = srs.session(new Date(t));
      srs.grade(s.next!.card.id, Rating.Good, 1500, new Date(t));
      t += 30_000;
    }
    expect(srs.answeredSince(start)).toBe(before + 3);
  });
});
