import { and, eq } from "drizzle-orm";
import { Rating, State } from "ts-fsrs";
import { cards, sentences, words } from "@/db/schema";
import { db } from "@/lib/db";
import { seeded, shuffle } from "@/lib/exercise";
import { grade, type GradeResult } from "@/lib/srs";
import { classifySentence } from "@/lib/mistakes";

// Phase 2's exercises (build plan, step 4; approved plan 2026-11-12).
// Computed at review time from the sentence and the deck, never stored, so
// nothing goes stale. Which exercise a card gets, and what counts as right,
// are decided on the SERVER: the page's claim is never trusted.

type SentenceRow = typeof sentences.$inferSelect;
type CardRow = typeof cards.$inferSelect;

export type ExerciseType = "translate" | "tiles" | "listen";

/**
 * New cards start with translate (recognition). After that the three take
 * turns: tiles, then listening, then translate. Listening needs the
 * sentence's recording; without it, that turn is translate.
 */
export function exerciseFor(card: Pick<CardRow, "state" | "reps">, hasAudio: boolean): ExerciseType {
  if (card.state === State.New) return "translate";
  const turn = card.reps % 3;
  if (turn === 1) return "tiles";
  if (turn === 2) return hasAudio ? "listen" : "translate";
  return "translate";
}

const seedOf = (card: Pick<CardRow, "id" | "reps">) => card.id * 7919 + card.reps;
const norm = (s: string) => s.trim().toLowerCase();
/** Whitespace is not a word: "ขอโทษค่ะ ฉันไม่เข้าใจ" is the same answer with or without the space. */
const squash = (s: string) => s.replace(/\s+/g, "");

export type TranslateEx = { type: "translate" | "listen"; options: string[] };
export type TilesEx = { type: "tiles"; tiles: { id: string; text: string }[] };
export type SentenceExercise = TranslateEx | TilesEx;

export function buildExercise(
  s: Pick<SentenceRow, "thai" | "english" | "tokens" | "words" | "audioFile">,
  card: Pick<CardRow, "id" | "reps" | "state">,
  otherSentences: { english: string }[],
  otherWords: string[],
): SentenceExercise {
  const rand = seeded(seedOf(card));
  const type = exerciseFor(card, Boolean(s.audioFile));
  if (type === "translate" || type === "listen") {
    const seen = new Set([norm(s.english)]);
    const picks: string[] = [];
    for (const o of shuffle(otherSentences, rand)) {
      if (picks.length === 3) break;
      if (seen.has(norm(o.english))) continue; // "I don't know." from two speakers is one option
      seen.add(norm(o.english));
      picks.push(o.english);
    }
    return { type, options: shuffle([s.english, ...picks], rand) };
  }
  // The sentence's own tokens, plus one or two decoys: seed words it does not use.
  const decoys = shuffle(otherWords.filter((w) => !s.words.includes(w)), rand).slice(0, s.tokens.length > 4 ? 2 : 1);
  const tiles = [...s.tokens, ...decoys].map((text, i) => ({ id: `t${i}`, text }));
  return { type: "tiles", tiles: shuffle(tiles, rand) };
}

export function isRight(s: Pick<SentenceRow, "thai" | "english">, type: ExerciseType, answer: string | string[]): boolean {
  if (type === "translate" || type === "listen") return typeof answer === "string" && norm(answer) === norm(s.english);
  return Array.isArray(answer) && squash(answer.join("")) === squash(s.thai);
}

export type SentenceAnswer = GradeResult & { correct: boolean; expected: string };

/**
 * Grade a sentence exercise on the server. The exercise type is recomputed
 * from the card; an answer to any other type is refused, so a page cannot
 * pick the easier exercise. Right is Good, wrong is Again (with the answer
 * kept for the mistake log), through grade(): one transaction.
 */
export function gradeSentenceAnswer(cardId: number, type: ExerciseType, answer: string | string[], responseMs: number | null, now = new Date()): SentenceAnswer {
  const row = db().select().from(cards).innerJoin(sentences, eq(sentences.id, cards.itemId))
    .where(and(eq(cards.id, cardId), eq(cards.itemType, "sentence"))).get();
  if (!row) throw new Error(`no sentence card ${cardId}`);
  if (exerciseFor(row.cards, Boolean(row.sentences.audioFile)) !== type) throw new Error("wrong exercise for this card");
  const correct = isRight(row.sentences, type, answer);
  const given = Array.isArray(answer) ? answer.join(" ") : answer;
  const r = grade(cardId, correct ? Rating.Good : Rating.Again, responseMs, now, correct ? null : given.slice(0, 200), {
    ...classifySentence(type, row.sentences.tokens, answer), itemKey: row.sentences.thai,
    expected: type === "tiles" ? row.sentences.thai : row.sentences.english,
  });
  return { ...r, correct, expected: type === "tiles" ? row.sentences.thai : row.sentences.english };
}

/** A sentence's seed words the learner has not started yet, glossed for a new sentence. */
export function newWordsIn(s: Pick<SentenceRow, "words">): { thai: string; english: string; paiboon: string }[] {
  if (!s.words.length) return [];
  return db().select({ thai: words.thai, english: words.english, paiboon: words.paiboon, status: words.status }).from(words).all()
    .filter((w) => s.words.includes(w.thai) && w.status === "new")
    .map(({ thai, english, paiboon }) => ({ thai, english, paiboon }));
}
