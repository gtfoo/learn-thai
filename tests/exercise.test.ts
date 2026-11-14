import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Rating } from "ts-fsrs";
import { beforeAll, describe, expect, test } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-ex-"));
let ex: typeof import("@/lib/exercise");
let raw: typeof import("@/lib/db").rawDb;

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  (await import("@/lib/content")).importWords(undefined, new Date("2026-11-01T00:00:00Z"), {});
  ex = await import("@/lib/exercise");
  raw = (await import("@/lib/db")).rawDb;
});

const POOL = [
  { english: "rice", tags: ["food"] }, { english: "water", tags: ["food"] }, { english: "fish", tags: ["food"] },
  { english: "chicken", tags: ["food"] }, { english: "Rice", tags: ["food"] }, { english: "one", tags: ["numbers"] },
  { english: "two", tags: ["numbers"] }, { english: "big", tags: ["describing"] },
];

describe("wordOptions", () => {
  test("four options, the answer exactly once, no two reading the same", () => {
    for (let seed = 0; seed < 200; seed++) {
      const o = ex.wordOptions({ english: "rice", tags: ["food"] }, POOL, seed);
      expect(o).toHaveLength(4);
      expect(o.filter((x) => x.toLowerCase() === "rice")).toHaveLength(1); // "Rice" never joins "rice"
      expect(new Set(o.map((x) => x.toLowerCase())).size).toBe(4);
    }
  });

  test("prefers the same group, and is stable for a given seed", () => {
    const o = ex.wordOptions({ english: "rice", tags: ["food"] }, POOL, 7);
    expect(o.filter((x) => ["water", "fish", "chicken"].includes(x))).toHaveLength(3);
    expect(ex.wordOptions({ english: "rice", tags: ["food"] }, POOL, 7)).toEqual(o);
  });

  test("a small pool still never repeats the answer", () => {
    const o = ex.wordOptions({ english: "a", tags: ["x"] }, [{ english: "a", tags: ["x"] }, { english: "b", tags: ["y"] }], 1);
    expect(o.sort()).toEqual(["a", "b"]);
  });
});

describe("gradeWordAnswer", () => {
  const cardOf = (thai: string) =>
    (raw().prepare("select c.id from cards c join words w on w.id = c.item_id where w.thai = ?").get(thai) as { id: number }).id;
  const lastReview = () => raw().prepare("select rating, answer from reviews order by id desc limit 1").get();

  test("a right answer is decided on the server and writes Good", () => {
    const r = ex.gradeWordAnswer(cardOf("น้ำ"), "water", 1200);
    expect(r.correct).toBe(true);
    expect(lastReview()).toEqual({ rating: Rating.Good, answer: null });
  });

  test("a wrong answer writes Again and records what was chosen", () => {
    const r = ex.gradeWordAnswer(cardOf("ปลา"), "chicken", 900);
    expect(r).toMatchObject({ correct: false, expected: "fish" });
    expect(lastReview()).toEqual({ rating: Rating.Again, answer: "chicken" });
  });

  test("a card that does not exist is refused and writes nothing", () => {
    const before = (raw().prepare("select count(*) n from reviews").get() as { n: number }).n;
    expect(() => ex.gradeWordAnswer(999999, "water", 1)).toThrow(/no word card/);
    expect((raw().prepare("select count(*) n from reviews").get() as { n: number }).n).toBe(before);
  });
});
