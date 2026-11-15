import { sql } from "drizzle-orm";
import { activity } from "@/db/schema";
import { db } from "@/lib/db";
import { TIME_ZONE } from "@/lib/srs";

// The forgiving streak (build plan, "Motivation and gamification"): a day
// counts when anything was done; up to two missed days a week (Mon-Sun) are
// covered automatically, and a covered day keeps the streak without adding
// to it. No "your streak is about to die" message, ever: the streak only
// says what is true. The weekly goal is 5 active days out of 7.

export const REST_DAYS_PER_WEEK = 2;
export const WEEKLY_GOAL = 5;

/** The learner's calendar day, as YYYY-MM-DD. */
export function dayKey(now: Date, timeZone: string = TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const DAY = 86_400_000;
const toUtc = (k: string) => Date.parse(`${k}T00:00:00Z`);
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10);
const shift = (k: string, n: number) => fromUtc(toUtc(k) + n * DAY);
/** Monday of the week containing day k. */
export const weekOf = (k: string) => shift(k, -((new Date(toUtc(k)).getUTCDay() + 6) % 7));

export type Streak = { days: number; restUsedThisWeek: number; activeThisWeek: number; activeToday: boolean; week: { day: string; active: boolean; isToday: boolean }[] };

/**
 * Pure: the streak ending today, from the set of active days.
 * Today not done yet does not break anything; the streak runs to yesterday.
 */
export function computeStreak(active: Set<string>, today: string): Streak {
  const restUsed = new Map<string, number>();
  const first = [...active].sort()[0];
  let days = 0;
  let d = active.has(today) ? today : shift(today, -1);
  while (first && d >= first) {
    if (active.has(d)) {
      days++;
    } else {
      const w = weekOf(d);
      const used = restUsed.get(w) ?? 0;
      if (used >= REST_DAYS_PER_WEEK) break;
      restUsed.set(w, used + 1);
    }
    d = shift(d, -1);
  }
  const week = weekOf(today);
  const days7 = Array.from({ length: 7 }, (_, i) => shift(week, i)).map((day) => ({ day, active: active.has(day), isToday: day === today }));
  const activeThisWeek = days7.filter((d) => d.active).length;
  return { days, restUsedThisWeek: restUsed.get(week) ?? 0, activeThisWeek, activeToday: active.has(today), week: days7 };
}

type Tx = Pick<ReturnType<typeof db>, "insert">;

/** Count a review or a lesson toward today. Call inside the transaction that writes it. */
export function recordActivity(tx: Tx, now: Date, what: "review" | "lesson"): void {
  const day = dayKey(now);
  tx.insert(activity)
    .values({ day, reviews: what === "review" ? 1 : 0, lessons: what === "lesson" ? 1 : 0 })
    .onConflictDoUpdate({
      target: activity.day,
      set: what === "review" ? { reviews: sql`${activity.reviews} + 1` } : { lessons: sql`${activity.lessons} + 1` },
    })
    .run();
}

export function streakNow(now = new Date()): Streak {
  const days = new Set(db().select({ day: activity.day }).from(activity).all().map((r) => r.day));
  return computeStreak(days, dayKey(now));
}
