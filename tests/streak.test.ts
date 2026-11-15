import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { computeStreak, dayKey, weekOf } from "@/lib/streak";

const S = (...d: string[]) => new Set(d);
// 2026-11-09 is a Monday; 2026-11-15 a Sunday.

describe("dayKey and weeks", () => {
  test("the day is Singapore's: 23:59 and 00:01 SGT are different days", () => {
    expect(dayKey(new Date("2026-11-12T15:59:00Z"), "Asia/Singapore")).toBe("2026-11-12");
    expect(dayKey(new Date("2026-11-12T16:01:00Z"), "Asia/Singapore")).toBe("2026-11-13");
  });
  test("weeks start on Monday", () => {
    expect(weekOf("2026-11-15")).toBe("2026-11-09");
    expect(weekOf("2026-11-09")).toBe("2026-11-09");
    expect(weekOf("2026-11-16")).toBe("2026-11-16");
  });
});

describe("the forgiving streak", () => {
  test("consecutive active days count", () => {
    expect(computeStreak(S("2026-11-10", "2026-11-11", "2026-11-12"), "2026-11-12").days).toBe(3);
  });

  test("today not done yet does not break it", () => {
    const s = computeStreak(S("2026-11-10", "2026-11-11"), "2026-11-12");
    expect(s).toMatchObject({ days: 2, activeToday: false });
  });

  test("one or two missed days in a week are covered, and do not add to the count", () => {
    expect(computeStreak(S("2026-11-09", "2026-11-11", "2026-11-13"), "2026-11-13")).toMatchObject({ days: 3, restUsedThisWeek: 2 });
  });

  test("a third missed day in the same week breaks it", () => {
    // Mon active, Tue/Wed/Thu missed, Fri active: only Friday survives.
    expect(computeStreak(S("2026-11-09", "2026-11-13"), "2026-11-13").days).toBe(1);
  });

  test("rest days are per week: two misses this week and two last week still hold", () => {
    const active = S("2026-11-02", "2026-11-04", "2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09", "2026-11-11", "2026-11-13");
    expect(computeStreak(active, "2026-11-13").days).toBe(8);
  });

  test("nothing ever done is zero, not a run of covered days", () => {
    expect(computeStreak(S(), "2026-11-13")).toMatchObject({ days: 0, activeThisWeek: 0 });
  });

  test("the weekly goal counts active days Monday to Sunday", () => {
    expect(computeStreak(S("2026-11-08", "2026-11-09", "2026-11-10", "2026-11-15"), "2026-11-15").activeThisWeek).toBe(3);
  });
});

describe("activity is recorded with the write it counts", () => {
  test("a review and a lesson each mark the day, in their own transaction", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-streak-"));
    process.env.DATA_DIR = dir;
    (await import("@/lib/migrate")).runMigrations();
    (await import("@/lib/content")).importWords(undefined, new Date("2026-11-01T00:00:00Z"), {});
    const { importLetters, submitLesson } = await import("@/lib/path");
    const { grade, session } = await import("@/lib/srs");
    const { streakNow } = await import("@/lib/streak");
    const { rawDb } = await import("@/lib/db");
    importLetters();
    const now = new Date("2026-11-13T02:00:00Z"); // 10:00 SGT
    grade(session(now).next!.card.id, 3, 1000, now);
    submitLesson("u1.l1", 0, [], now);
    expect(rawDb().prepare("select day, reviews, lessons from activity").all()).toEqual([{ day: "2026-11-13", reviews: 1, lessons: 1 }]);
    expect(streakNow(now)).toMatchObject({ days: 1, activeToday: true });
  });
});
