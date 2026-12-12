import { and, asc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { fsrs, generatorParameters, type Card, type Grade, Rating, State } from "ts-fsrs";
import { cards, letters, mistakes, reviews, sentences, words } from "@/db/schema";
import { db } from "@/lib/db";
import { recordActivity } from "@/lib/streak";
import { recordMistake, type Classified } from "@/lib/mistakes";
import { isRareLetter } from "@/lib/lessons";

// The daily session, per the build plan: cards that are due come first
// (oldest first), then up to NEW_PER_DAY new ones. "Day" is the learner's
// day, Asia/Singapore by default. A new card introduced at 23:50 counts
// against that day, not the next.

// Lowered from 10 and 5 on 2026-12-11: word lessons now introduce words too,
// and the owner found a day's review "way too long" (41 cards that day).
export const NEW_PER_DAY = Number(process.env.NEW_PER_DAY ?? 5);
export const NEW_SENTENCES_PER_DAY = Number(process.env.NEW_SENTENCES_PER_DAY ?? 3);
/**
 * One sitting is this many answers, then a break screen offers another round.
 * At ~5 s a card (median of the owner's reviews) that is a couple of minutes;
 * sentence cards take longer. The day's queue is unchanged, only chunked.
 */
export const SITTING = 15;
/** A sitting older than this is stale (a tab left open): start a fresh one. */
export const SITTING_MAX_AGE_MS = 3 * 3_600_000;

/** Answers given since a sitting started. */
export function answeredSince(from: Date): number {
  return db().select({ n: sql<number>`count(*)` }).from(reviews).where(gte(reviews.reviewedAt, from)).get()?.n ?? 0;
}
/** A new sentence unlocks once all but this many of its words have been started. */
export const UNSEEN_WORDS_ALLOWED = 2;
export const TIME_ZONE = process.env.LEARNER_TZ ?? "Asia/Singapore";

const scheduler = fsrs(generatorParameters({ enable_fuzz: true, request_retention: 0.9 }));

/** The UTC instant at which the learner's current day began. */
export function dayStart(now: Date, timeZone: string = TIME_ZONE): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  // The local wall-clock time, read as if it were UTC, minus the real
  // instant, is the zone's offset at that moment.
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  const offset = asUtc - Math.floor(now.getTime() / 1000) * 1000;
  return new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day) - offset);
}

type CardRow = typeof cards.$inferSelect;
type WordRow = typeof words.$inferSelect;
type LetterRow = typeof letters.$inferSelect;
type SentenceRow = typeof sentences.$inferSelect;
export type QueueItem =
  | { kind: "word"; card: CardRow; word: WordRow }
  | { kind: "letter"; card: CardRow; letter: LetterRow }
  | { kind: "sentence"; card: CardRow; sentence: SentenceRow };
export type Session = {
  next: QueueItem | null;
  due: number;
  newLeft: number; // words
  newSentencesLeft: number;
  doneToday: number;
  correctToday: number;
  laterToday: number;
};

/** How many new cards the learner has started today. */
/**
 * How many cards of one kind the learner started today. A review whose logged
 * state is New is that card's first. Per kind, deliberately: the first version
 * counted every kind, so four letters missed in a lesson silently used up four
 * of the day's ten new words (found 2026-11-15, while adding sentences).
 */
function newStartedToday(now: Date, kind: "word" | "sentence"): number {
  return (
    db()
      .select({ n: sql<number>`count(*)` })
      .from(reviews)
      .innerJoin(cards, eq(cards.id, reviews.cardId))
      .where(and(eq(reviews.state, State.New), eq(cards.itemType, kind), gte(reviews.reviewedAt, dayStart(now))))
      .get()?.n ?? 0
  );
}

/** New sentences that unlock now: all but UNSEEN_WORDS_ALLOWED of their words started, in batch order. */
function unlockedNewSentences(limit: number) {
  if (limit <= 0) return [];
  const started = new Set(
    db().select({ thai: words.thai, status: words.status }).from(words).all().filter((w) => w.status !== "new").map((w) => w.thai),
  );
  return db()
    .select()
    .from(cards)
    .innerJoin(sentences, and(eq(cards.itemType, "sentence"), eq(sentences.id, cards.itemId)))
    .where(eq(cards.state, State.New))
    .orderBy(asc(sentences.id))
    .all()
    .filter((r) => r.sentences.words.filter((w) => !started.has(w)).length <= UNSEEN_WORDS_ALLOWED)
    .slice(0, limit);
}

export function session(now: Date = new Date()): Session {
  const d = db();
  const dueRows = d
    .select()
    .from(cards)
    .innerJoin(words, and(eq(cards.itemType, "word"), eq(words.id, cards.itemId)))
    .where(and(ne(cards.state, State.New), lte(cards.due, now)))
    .orderBy(asc(cards.due), asc(cards.id))
    .all();
  const newLeft = Math.max(0, NEW_PER_DAY - newStartedToday(now, "word"));
  const newRows = newLeft
    ? d
        .select()
        .from(cards)
        .innerJoin(words, and(eq(cards.itemType, "word"), eq(words.id, cards.itemId)))
        .where(eq(cards.state, State.New))
        // Words met in a passed word lesson come first, in the order they were met.
        .orderBy(sql`${words.introducedAt} IS NULL`, asc(words.introducedAt), asc(words.id))
        .limit(newLeft)
        .all()
    : [];
  const doneToday =
    d.select({ n: sql<number>`count(*)` }).from(reviews).where(gte(reviews.reviewedAt, dayStart(now))).get()?.n ?? 0;
  const correctToday =
    d.select({ n: sql<number>`count(*)` }).from(reviews)
      .where(and(gte(reviews.reviewedAt, dayStart(now)), sql`${reviews.rating} > 1`)).get()?.n ?? 0;
  const endOfDay = new Date(dayStart(now).getTime() + 86_400_000);
  const laterToday =
    d
      .select({ n: sql<number>`count(*)` })
      .from(cards)
      .where(and(ne(cards.state, State.New), sql`${cards.due} > ${now.getTime()}`, sql`${cards.due} < ${endOfDay.getTime()}`))
      .get()?.n ?? 0;
  // Letter cards exist only for letters missed in a lesson, so even a new one
  // is due at once: it comes back in the next review, oldest first with words.
  const letterRows = d
    .select()
    .from(cards)
    .innerJoin(letters, and(eq(cards.itemType, "letter"), eq(letters.id, cards.itemId)))
    .where(sql`(${cards.state} = ${State.New} OR ${cards.due} <= ${now.getTime()})`)
    .orderBy(asc(cards.due), asc(cards.id))
    .all()
    // Rare letters are asked less (2026-12-12): their cards wait out of the queue.
    .filter((r) => !isRareLetter(r.letters.key));
  const sentenceDue = d
    .select()
    .from(cards)
    .innerJoin(sentences, and(eq(cards.itemType, "sentence"), eq(sentences.id, cards.itemId)))
    .where(and(ne(cards.state, State.New), lte(cards.due, now)))
    .all();
  const due: QueueItem[] = [
    ...dueRows.map((r) => ({ kind: "word" as const, card: r.cards, word: r.words })),
    ...letterRows.map((r) => ({ kind: "letter" as const, card: r.cards, letter: r.letters })),
    ...sentenceDue.map((r) => ({ kind: "sentence" as const, card: r.cards, sentence: r.sentences })),
  ];
  // Weak spots first (build plan, Phase 4): among cards that are due anyway,
  // the ones with an open mistake come before the rest; then oldest due.
  const open = new Set(
    d.select({ t: mistakes.itemType, k: mistakes.itemKey }).from(mistakes).where(eq(mistakes.cleared, false)).all().map((m) => `${m.t}\u0000${m.k}`),
  );
  const keyOf = (q: QueueItem) => `${q.kind}\u0000${q.kind === "word" ? q.word.thai : q.kind === "letter" ? q.letter.key : q.sentence.thai}`;
  due.sort((a, b) => Number(open.has(keyOf(b))) - Number(open.has(keyOf(a))) || a.card.due.getTime() - b.card.due.getTime() || a.card.id - b.card.id);
  // Order, per the plan: due first, then new words, then new sentences, so a
  // sentence's words are started before the sentence that uses them.
  const newSentences = unlockedNewSentences(Math.max(0, NEW_SENTENCES_PER_DAY - newStartedToday(now, "sentence")));
  const firstNew: QueueItem | null = newRows[0]
    ? { kind: "word", card: newRows[0].cards, word: newRows[0].words }
    : newSentences[0]
      ? { kind: "sentence", card: newSentences[0].cards, sentence: newSentences[0].sentences }
      : null;
  return {
    next: due[0] ?? firstNew,
    due: due.length,
    newLeft: newRows.length,
    newSentencesLeft: newSentences.length,
    doneToday,
    correctToday,
    laterToday,
  };
}

const toFsrs = (c: CardRow): Card => ({
  due: c.due,
  stability: c.stability,
  difficulty: c.difficulty,
  scheduled_days: c.scheduledDays,
  learning_steps: c.learningSteps,
  reps: c.reps,
  lapses: c.lapses,
  state: c.state as State,
  last_review: c.lastReview ?? undefined,
});

/**
 * The plan's promotion rule: a word is known once its card's stability passes
 * KNOWN_STABILITY_DAYS and none of its last 3 reviews was Again.
 */
export const KNOWN_STABILITY_DAYS = 7;
export function isKnown(stability: number, lastRatings: number[]): boolean {
  return stability >= KNOWN_STABILITY_DAYS && lastRatings.length >= 3 && !lastRatings.slice(0, 3).includes(Rating.Again);
}

export type GradeResult = { status: WordRow["status"]; due: Date; state: State };

/** Rate one card: schedule it, log the review and move the word's status, in one transaction. */
export function grade(
  cardId: number,
  rating: Grade,
  responseMs: number | null,
  now: Date = new Date(),
  answer: string | null = null,
  mistake?: Classified & { itemKey: string; expected: string },
): GradeResult {
  if (![Rating.Again, Rating.Hard, Rating.Good, Rating.Easy].includes(rating)) throw new Error(`bad rating ${rating}`);
  return db().transaction((tx) => {
    const row = tx.select().from(cards).where(eq(cards.id, cardId)).get();
    if (!row) throw new Error(`no card ${cardId}`);
    const { card, log } = scheduler.next(toFsrs(row), now, rating);

    tx.update(cards)
      .set({
        due: card.due,
        stability: card.stability,
        difficulty: card.difficulty,
        scheduledDays: card.scheduled_days,
        learningSteps: card.learning_steps,
        reps: card.reps,
        lapses: card.lapses,
        state: card.state,
        lastReview: card.last_review ?? now,
      })
      .where(eq(cards.id, cardId))
      .run();
    tx.insert(reviews)
      .values({
        cardId,
        rating,
        state: log.state, // the state BEFORE this review, as ts-fsrs logs it
        due: log.due,
        stability: log.stability,
        difficulty: log.difficulty,
        scheduledDays: log.scheduled_days,
        learningSteps: log.learning_steps,
        reviewedAt: now,
        responseMs: responseMs === null ? null : Math.max(0, Math.round(responseMs)),
        answer,
      })
      .run();

    const word = tx.select().from(words).where(eq(words.id, row.itemId)).get();
    if (!word) throw new Error(`card ${cardId} has no word`);
    const last = tx
      .select({ rating: reviews.rating })
      .from(reviews)
      .where(eq(reviews.cardId, cardId))
      .orderBy(sql`${reviews.reviewedAt} desc, ${reviews.id} desc`)
      .limit(3)
      .all()
      .map((r) => r.rating);
    const status: WordRow["status"] = isKnown(card.stability, last)
      ? "known"
      : rating === Rating.Again || word.status === "new"
        ? "learning"
        : word.status === "known"
          ? "known"
          : "learning";
    if (status !== word.status) tx.update(words).set({ status }).where(inArray(words.id, [word.id])).run();
    recordActivity(tx, now, "review");
    // The mistake log, in the same transaction as the review it explains.
    if (mistake && rating === Rating.Again) {
      recordMistake(tx, { at: now, source: "review", itemType: row.itemType, given: answer, ...mistake });
    }
    return { status, due: card.due, state: card.state };
  });
}
