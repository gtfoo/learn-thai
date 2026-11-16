import { and, eq, gte } from "drizzle-orm";
import { mistakes, sentences, words } from "@/db/schema";
import { db } from "@/lib/db";
import { wordOptions } from "@/lib/exercise";
import { letterReviewQuestion, type MCQ } from "@/lib/lessons";
import { CATEGORIES, type Category, classifyQuestion, clearMistakes, recordMistake } from "@/lib/mistakes";
import { seeded, shuffle } from "@/lib/random";
import { recordActivity } from "@/lib/streak";

// Weak-spot practice (build plan Phase 4: "weight new sessions toward your top
// error types"). Built from OPEN mistakes of the last 30 days: an item is
// picked in proportion to its mistakes, so the most frequent kinds come up
// most. Practice never moves the FSRS schedule; a right answer clears the
// item's open mistakes, a wrong one logs another. Graded on the server from
// a regenerated question, like everything else.

const WINDOW_DAYS = 30;
export const PRACTICE_SIZE = 8;

type ItemType = "word" | "letter" | "sentence";
export type WeakItem = { itemType: ItemType; itemKey: string; count: number; category: Category; kind: string };

export function weakSpots(now = new Date()): { items: WeakItem[]; byCategory: Record<Category, number> } {
  const since = new Date(now.getTime() - WINDOW_DAYS * 86_400_000);
  const rows = db().select().from(mistakes).where(and(eq(mistakes.cleared, false), gte(mistakes.at, since))).all();
  const byItem = new Map<string, WeakItem>();
  const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
  for (const r of rows) {
    byCategory[r.category as Category] = (byCategory[r.category as Category] ?? 0) + 1;
    const k = `${r.itemType}\u0000${r.itemKey}`;
    const cur = byItem.get(k);
    if (cur) cur.count++;
    else byItem.set(k, { itemType: r.itemType, itemKey: r.itemKey, count: 1, category: r.category as Category, kind: r.kind });
  }
  return { items: [...byItem.values()].sort((a, b) => b.count - a.count), byCategory };
}

/** The question practice asks about an item, seeded so the server can regenerate it. */
export function practiceQuestion(itemType: ItemType, itemKey: string, seed: number): MCQ | null {
  if (itemType === "letter") return letterReviewQuestion(itemKey, seed);
  if (itemType === "word") {
    const all = db().select({ thai: words.thai, english: words.english, tags: words.tags, paiboon: words.paiboon, audio: words.audioFile }).from(words).all();
    const w = all.find((x) => x.thai === itemKey);
    if (!w) return null;
    const options = wordOptions(w, all.filter((x) => x.english !== w.english), seed);
    return {
      id: `practice.word.${itemKey}`, kind: "mc", itemKey, ask: "What does this mean?",
      prompt: { text: w.thai, lang: "th", big: true, audio: w.audio }, options: options.map((o) => ({ id: o, label: o })),
      answerId: w.english, explain: `${w.thai} (${w.paiboon}) means "${w.english}"`,
    };
  }
  const all = db().select().from(sentences).all();
  const s = all.find((x) => x.thai === itemKey);
  if (!s) return null;
  const rand = seeded(seed);
  const seen = new Set([s.english.toLowerCase()]);
  const others = shuffle(all.filter((x) => x.id !== s.id), rand).map((x) => x.english).filter((e) => !seen.has(e.toLowerCase()) && (seen.add(e.toLowerCase()), true)).slice(0, 3);
  return {
    id: `practice.sentence.${itemKey}`, kind: "mc", itemKey, ask: "What does this mean?",
    prompt: { text: s.thai, lang: "th", audio: s.audioFile }, options: shuffle([s.english, ...others], rand).map((o) => ({ id: o, label: o })),
    answerId: s.english, explain: `${s.thai} (${s.paiboon})`,
  };
}

export type PracticeCard = { itemType: ItemType; itemKey: string; seed: number; q: MCQ };

/** Up to PRACTICE_SIZE questions, items drawn in proportion to their open mistakes. */
export function practiceSet(now = new Date(), round = 0): PracticeCard[] {
  const { items } = weakSpots(now);
  const rand = seeded(Math.floor(now.getTime() / 86_400_000) * 31 + round);
  const pool = [...items];
  const out: PracticeCard[] = [];
  while (pool.length && out.length < PRACTICE_SIZE) {
    const total = pool.reduce((n, i) => n + i.count, 0);
    let r = rand() * total;
    const idx = pool.findIndex((i) => (r -= i.count) < 0);
    const [it] = pool.splice(idx < 0 ? 0 : idx, 1);
    const seed = Math.floor(rand() * 1e9);
    const q = practiceQuestion(it.itemType, it.itemKey, seed);
    if (q) out.push({ itemType: it.itemType, itemKey: it.itemKey, seed, q });
  }
  return out;
}

/** Grade one practice answer from the regenerated question; clear or log, and count the day. */
export function gradePractice(itemType: ItemType, itemKey: string, seed: number, chosen: string, now = new Date()) {
  const q = practiceQuestion(itemType, itemKey, seed);
  if (!q) throw new Error("no such practice item");
  const correct = chosen === q.answerId;
  db().transaction((tx) => {
    if (correct) clearMistakes(tx, itemType, itemKey);
    else {
      const c = itemType === "letter" ? classifyQuestion(q, chosen) : itemType === "word"
        ? { category: "words" as const, kind: "word meaning" } : { category: "sentences" as const, kind: "sentence meaning" };
      recordMistake(tx, { at: now, source: "practice", itemType, itemKey, expected: q.answerId, given: chosen, ...c });
    }
    recordActivity(tx, now, "lesson");
  });
  return { correct, expected: q.answerId };
}
