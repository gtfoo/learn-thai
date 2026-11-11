// Constructs, not just requires: require('better-sqlite3') exits 0 on a real
// ABI mismatch, because it never loads the binary. :memory: touches no file.
import Database from "better-sqlite3";
import { expect, test } from "vitest";

test("better-sqlite3 binding loads under this Node", () => {
  const db = new Database(":memory:");
  expect(db.prepare("select 1 as ok").get()).toEqual({ ok: 1 });
  db.close();
});
