import { eq } from "drizzle-orm";
import { Rating } from "ts-fsrs";
import { cards, words } from "@/db/schema";
import { db } from "@/lib/db";
import { grade, type GradeResult } from "@/lib/srs";

export { seeded, shuffle } from "@/lib/random";
import { shuffle, seeded } from "@/lib/random";

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Four English options for a word: the answer plus three others, preferring
 * words from the same group (a food word among food words is a real choice).
 * Never the answer twice, never two options that read the same.
 */
export function wordOptions(
  answer: { english: string; tags: string[] },
  pool: { english: string; tags: string[] }[],
  seed: number,
  n = 4,
): string[] {
  const rand = seeded(seed);
  const taken = new Set([norm(answer.english)]);
  const pick: string[] = [];
  const tag = answer.tags[0];
  const sameTag = shuffle(pool.filter((p) => p.tags[0] === tag), rand);
  const others = shuffle(pool.filter((p) => p.tags[0] !== tag), rand);
  for (const p of [...sameTag, ...others]) {
    if (pick.length >= n - 1) break;
    if (taken.has(norm(p.english))) continue;
    taken.add(norm(p.english));
    pick.push(p.english);
  }
  return shuffle([answer.english, ...pick], rand);
}

export type AnswerResult = GradeResult & { correct: boolean; expected: string };

/**
 * Grade a tapped answer on the SERVER. The page knows the right answer so its
 * feedback is instant, but nothing it claims is trusted: correctness is decided
 * here, from the database. Right is Good, wrong is Again, through grade(), so
 * it is one transaction with its review log; a wrong choice is recorded.
 */
export function gradeWordAnswer(cardId: number, chosen: string, responseMs: number | null, now = new Date()): AnswerResult {
  const row = db().select().from(cards).innerJoin(words, eq(words.id, cards.itemId)).where(eq(cards.id, cardId)).get();
  if (!row || row.cards.itemType !== "word") throw new Error(`no word card ${cardId}`);
  const correct = norm(chosen) === norm(row.words.english);
  const result = grade(cardId, correct ? Rating.Good : Rating.Again, responseMs, now, correct ? null : chosen.slice(0, 200),
    { category: "words", kind: "word meaning", itemKey: row.words.thai, expected: row.words.english });
  return { ...result, correct, expected: row.words.english };
}
