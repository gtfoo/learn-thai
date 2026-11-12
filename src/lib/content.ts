import { and, eq, isNull, sql } from "drizzle-orm";
import { createEmptyCard } from "ts-fsrs";
import audioManifest from "../../content/audio-manifest.json";
import enriched from "../../content/words.enriched.json";
import { cards, words, type Syllable } from "@/db/schema";
import { db } from "@/lib/db";

// Content flows one way: the pipeline writes content/words.enriched.json on
// the laptop, the release carries it (a static import, so the tracer bundles
// it), and the server upserts it at every start.
//
// The import owns CONTENT fields only: english, paiboon, syllables, tags,
// and audio_file (from content/audio-manifest.json, written by pipeline/audio.py).
// It never writes status, never changes an existing card and never touches
// reviews. Those are the learner's history and must survive every deploy.
// A word dropped from the content file is left in place, not deleted: its
// card may have reviews, and deleting it would orphan them.

export type ContentWord = {
  thai: string;
  english: string;
  tags: string[];
  paiboon: string;
  syllables: Syllable[];
};

export const CONTENT_WORDS = enriched as ContentWord[];
export const AUDIO_MANIFEST = audioManifest as Record<string, string>;

export type ImportResult = { words: number; inserted: number; cardsCreated: number };

export function importWords(
  entries: ContentWord[] = CONTENT_WORDS,
  now: Date = new Date(),
  audio: Record<string, string> = AUDIO_MANIFEST,
): ImportResult {
  const d = db();
  return d.transaction((tx) => {
    const before = tx.select({ n: sql<number>`count(*)` }).from(words).get()?.n ?? 0;

    for (const w of entries) {
      tx.insert(words)
        .values({
          thai: w.thai,
          english: w.english,
          paiboon: w.paiboon,
          syllables: w.syllables,
          tags: w.tags,
          audioFile: audio[w.thai] ?? null,
          source: "seed",
        })
        .onConflictDoUpdate({
          target: words.thai,
          set: {
            english: w.english,
            paiboon: w.paiboon,
            syllables: w.syllables,
            tags: w.tags,
            audioFile: audio[w.thai] ?? null,
            updatedAt: now,
          },
        })
        .run();
    }

    // One recognition card per word that has none. Existing cards are never
    // rewritten: ON CONFLICT DO NOTHING on the (item, direction) unique index.
    const missing = tx
      .select({ id: words.id })
      .from(words)
      .leftJoin(cards, and(eq(cards.itemType, "word"), eq(cards.itemId, words.id), eq(cards.direction, "recognise")))
      .where(isNull(cards.id))
      .all();
    for (const { id } of missing) {
      const c = createEmptyCard(now);
      tx.insert(cards)
        .values({
          itemType: "word",
          itemId: id,
          direction: "recognise",
          due: c.due,
          stability: c.stability,
          difficulty: c.difficulty,
          scheduledDays: c.scheduled_days,
          learningSteps: c.learning_steps,
          reps: c.reps,
          lapses: c.lapses,
          state: c.state,
          lastReview: c.last_review ?? null,
        })
        .onConflictDoNothing()
        .run();
    }

    const after = tx.select({ n: sql<number>`count(*)` }).from(words).get()?.n ?? 0;
    return { words: after, inserted: after - before, cardsCreated: missing.length };
  });
}
