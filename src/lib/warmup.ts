import { and, asc, eq, inArray, lte, ne } from "drizzle-orm";
import { State } from "ts-fsrs";
import { cards, letters, words } from "@/db/schema";
import { db } from "@/lib/db";
import { wordOptions } from "@/lib/exercise";
import { letterReviewQuestion, type MCQ } from "@/lib/lessons";

// Reviews inside lessons (owner, 2026-12-08: lessons on most days, reviews on
// 5 of 18). A lesson opens with up to WARMUP cards that are due now. They are
// the daily review's own cards, asked with its seeds and graded by its own
// actions (answerWord, answerLetter), so they are real reviews: FSRS moves,
// nothing is faked. They are not part of the lesson, whose questions stay a
// pure function of (lesson, attempt) and whose grade never counts them.

export const WARMUP = 3;
export type WarmupCard = { kind: "word" | "letter"; cardId: number; q: MCQ };

export function warmup(now = new Date(), n = WARMUP): WarmupCard[] {
  const d = db();
  const due = d.select().from(cards)
    .where(and(inArray(cards.itemType, ["word", "letter"]), ne(cards.state, State.New), lte(cards.due, now)))
    .orderBy(asc(cards.due), asc(cards.id)).limit(n).all();
  if (!due.length) return [];
  const pool = d.select({ english: words.english, tags: words.tags }).from(words).all();
  const out: WarmupCard[] = [];
  for (const c of due) {
    const seed = c.id * 7919 + c.reps; // the review page's seed: same card, same question
    if (c.itemType === "word") {
      const w = d.select().from(words).where(eq(words.id, c.itemId)).get();
      if (!w) continue;
      out.push({
        kind: "word", cardId: c.id,
        q: {
          id: `warmup.${c.id}.${c.reps}`, kind: "mc", itemKey: `w:${w.thai}`, ask: "From your review: what does this mean?",
          prompt: { text: w.thai, lang: "th", big: w.thai.length <= 6, audio: w.audioFile },
          options: wordOptions(w, pool.filter((p) => p.english !== w.english), seed).map((o) => ({ id: o, label: o })),
          answerId: w.english, explain: `${w.thai} (${w.paiboon}) means "${w.english}"`,
        },
      });
    } else {
      const l = d.select().from(letters).where(eq(letters.id, c.itemId)).get();
      const q = l && letterReviewQuestion(l.key, seed);
      if (q) out.push({ kind: "letter", cardId: c.id, q: { ...q, id: `warmup.${c.id}.${c.reps}`, ask: `From your review: ${q.ask.charAt(0).toLowerCase()}${q.ask.slice(1)}` } });
    }
  }
  return out;
}

/** How many cards are due now, warm-up included: shown when a lesson ends. */
export function dueNow(now = new Date()): number {
  return db().select().from(cards).where(and(ne(cards.state, State.New), lte(cards.due, now))).all().length;
}
