import { gte, sql } from "drizzle-orm";
import { mistakes, reviews, words } from "@/db/schema";
import { db } from "@/lib/db";
import { CATEGORIES, type Category } from "@/lib/mistakes";
import { pathState } from "@/lib/path";
import { weakSpots } from "@/lib/practice";
import { dayKey } from "@/lib/streak";

// The build plan's "simple stats page: words known, reviews per day, weakest
// tones". Days are the learner's (Asia/Singapore), as everywhere else.

export function stats(now = new Date(), days = 14) {
  const d = db();
  const counts = Object.fromEntries(
    d.select({ status: words.status, n: sql<number>`count(*)` }).from(words).groupBy(words.status).all().map((r) => [r.status, r.n]),
  ) as Record<string, number>;

  const since = new Date(now.getTime() - days * 86_400_000);
  const rows = d.select({ at: reviews.reviewedAt, rating: reviews.rating }).from(reviews).where(gte(reviews.reviewedAt, since)).all();
  const perDay = new Map<string, { reviews: number; right: number }>();
  for (let i = days - 1; i >= 0; i--) perDay.set(dayKey(new Date(now.getTime() - i * 86_400_000)), { reviews: 0, right: 0 });
  for (const r of rows) {
    const k = dayKey(r.at);
    const cur = perDay.get(k);
    if (!cur) continue;
    cur.reviews++;
    if (r.rating > 1) cur.right++;
  }
  const total = rows.length;
  const right = rows.filter((r) => r.rating > 1).length;

  const recent = d.select().from(mistakes).where(gte(mistakes.at, new Date(now.getTime() - 30 * 86_400_000))).all();
  const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
  for (const m of recent) byCategory[m.category as Category]++;

  // "Weakest tones": which tone you gave when another was right.
  const confusions = new Map<string, number>();
  for (const m of recent) {
    if ((m.kind === "tone rule" || m.kind === "tone listening") && m.expected && m.given) {
      const k = `${m.expected}\u0000${m.given}`;
      confusions.set(k, (confusions.get(k) ?? 0) + 1);
    }
  }

  const units = pathState().filter((u) => !u.comingIn);
  return {
    words: { known: counts.known ?? 0, learning: counts.learning ?? 0, new: counts.new ?? 0 },
    perDay: [...perDay].map(([day, v]) => ({ day, ...v })),
    accuracy: total ? Math.round((right / total) * 100) : null,
    reviews: total,
    byCategory,
    confusions: [...confusions].map(([k, n]) => ({ expected: k.split("\u0000")[0], given: k.split("\u0000")[1], n })).sort((a, b) => b.n - a.n),
    weakest: weakSpots(now).items.slice(0, 6),
    unitsDone: units.filter((u) => u.known).length,
    units: units.length,
  };
}
