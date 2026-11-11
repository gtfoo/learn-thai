import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, expect, test } from "vitest";

// A fresh DATA_DIR per run. db.ts reads it on first use, so it is set before
// the module is imported, and vitest isolates modules per test file.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-test-"));
let mod: typeof import("@/lib/migrate");
let raw: typeof import("@/lib/db").rawDb;

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  mod = await import("@/lib/migrate");
  raw = (await import("@/lib/db")).rawDb;
});

const journal = JSON.parse(fs.readFileSync(path.join("drizzle", "meta", "_journal.json"), "utf8"));

test("an empty database reports zero before migrating", () => {
  expect(mod.appliedMigrations()).toBe(0);
});

test("migrating from empty applies every journal entry and creates the tables", () => {
  expect(mod.runMigrations()).toBe(journal.entries.length);
  const tables = (raw().prepare("select name from sqlite_master where type='table'").all() as { name: string }[])
    .map((t) => t.name);
  expect(tables).toEqual(expect.arrayContaining(["words", "cards", "reviews"]));
});

test("running migrations again is a no-op", () => {
  const before = mod.appliedMigrations();
  expect(mod.runMigrations()).toBe(before);
});

test("the database file lands in DATA_DIR, not the working tree", () => {
  expect(fs.existsSync(path.join(dir, "learn-thai.db"))).toBe(true);
  expect(fs.existsSync(path.join(process.cwd(), "learn-thai.db"))).toBe(false);
});

test("a card for the same item and direction cannot be inserted twice", () => {
  const ins = raw().prepare(
    `insert into cards (item_type, item_id, direction, due, stability, difficulty, scheduled_days,
      learning_steps, reps, lapses, state) values ('word', 1, 'recognise', 0, 0, 0, 0, 0, 0, 0, 0)`,
  );
  ins.run();
  expect(() => ins.run()).toThrow(/UNIQUE/);
});
