// Constructs, not just requires: require('better-sqlite3') exits 0 on a real
// ABI mismatch because it never loads the binary. :memory: touches no file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

test("better-sqlite3 binding loads under this Node", () => {
  const Database = require("better-sqlite3");
  const db = new Database(":memory:");
  assert.equal(db.prepare("select 1 as ok").get().ok, 1);
  db.close();
});
