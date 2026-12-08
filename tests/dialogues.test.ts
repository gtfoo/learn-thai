import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import dialogues from "../content/dialogues.json";

// Dialogues per word unit (owner, 2026-12-08), unlocked when the unit is done.

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-dlg-"));
let D: typeof import("@/lib/dialogues");
let raw: typeof import("@/lib/db").rawDb;
beforeAll(async () => {
  process.env.DATA_DIR = dir;
  (await import("@/lib/migrate")).runMigrations();
  (await import("@/lib/content")).importWords(undefined, new Date("2026-11-01T00:00:00Z"));
  (await import("@/lib/path")).importLetters();
  D = await import("@/lib/dialogues");
  raw = (await import("@/lib/db")).rawDb;
});

describe("dialogues", () => {
  test("one per word unit; every line voiced by its speaker, the file on disk", () => {
    expect(D.dialogueList().map((d) => d.unit)).toEqual(["w1", "w2", "w3", "w4", "w5", "w6", "w7", "w8"]);
    for (const { unit } of D.dialogueList()) for (const l of D.dialogueFor(unit)!.lines) {
      expect(l.audio, `${l.speaker}: ${l.thai}`).toBeTruthy();
      expect(fs.existsSync(path.join(process.cwd(), "public", "audio", l.audio!))).toBe(true);
    }
  });

  test("locked until the unit is done (control), open after its test-out, graded from the content", () => {
    expect(D.dialogueOpen("w1")).toBe(false);
    expect(() => D.gradeDialogue("w1", [])).toThrow(/locked/);
    raw().prepare("insert into lesson_progress (lesson_id, attempts, best, last, total, passed) values ('w1.check', 1, 6, 6, 6, 1)").run();
    expect(D.dialogueOpen("w1")).toBe(true);
    const qs = (dialogues as { unit: string; questions: { answer: string; options: string[] }[] }[]).find((d) => d.unit === "w1")!.questions;
    const right = D.gradeDialogue("w1", qs.map((q) => q.answer), new Date("2026-12-08T03:00:00Z"));
    expect(right).toMatchObject({ right: qs.length, total: qs.length });
    expect((raw().prepare("select lessons from activity where day = '2026-12-08'").get() as { lessons: number }).lessons).toBe(1);
    const wrong = D.gradeDialogue("w1", qs.map((q) => q.options.find((o) => o !== q.answer)!), new Date("2026-12-09T03:00:00Z"));
    expect(wrong.right).toBe(0);
  });
});
