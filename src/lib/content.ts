import { and, eq, isNull, sql } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import { createEmptyCard } from "ts-fsrs";
import audioManifest from "../../content/audio-manifest.json";
import enriched from "../../content/words.enriched.json";
import sentencesJson from "../../content/sentences.json";
import spokenManifest from "../../content/audio-spoken.json";
import { cards, sentences, words, type Syllable } from "@/db/schema";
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

// A word gets its audio only if the file is actually there. Audio is
// committed in public/audio and ships in every release (owner's decision,
// 2026-11-12), so this guards one mistake: a manifest entry whose file was
// never committed, which would otherwise render a player that 404s. The
// release root is the working directory both in dev and in standalone.
function presentAudio(manifest: Record<string, string>, dir: string | undefined): Record<string, string> {
  if (!dir) return {};
  return Object.fromEntries(Object.entries(manifest).filter(([, f]) => fs.existsSync(path.join(dir, f))));
}

export function importWords(
  entries: ContentWord[] = CONTENT_WORDS,
  now: Date = new Date(),
  manifest: Record<string, string> = AUDIO_MANIFEST,
  audioDir: string | undefined = path.join(process.cwd(), "public", "audio"),
): ImportResult {
  const audio = presentAudio(manifest, audioDir);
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


export type ContentSentence = {
  thai: string;
  english: string;
  speaker: string;
  tokens: string[];
  paiboon: string;
  words: string[];
  batch: string;
};
export const CONTENT_SENTENCES = sentencesJson as ContentSentence[];
/** "speaker:thai" -> file, from pipeline/audio.py spoken. */
export const SPOKEN_MANIFEST = spokenManifest as Record<string, string>;

export type SentenceImport = { sentences: number; inserted: number; cardsCreated: number; skipped: string[] };

/**
 * Upsert the validated sentences, the same contract as words: content fields
 * only, never a card's state or a review, never deleted. A sentence whose
 * words are not all in the database is skipped, not imported half-known: it
 * would unlock on words the learner can never be shown.
 */
export function importSentences(
  entries: ContentSentence[] = CONTENT_SENTENCES,
  now: Date = new Date(),
  spoken: Record<string, string> = SPOKEN_MANIFEST,
  audioDir: string | undefined = path.join(process.cwd(), "public", "audio"),
): SentenceImport {
  const audio = presentAudio(spoken, audioDir);
  const d = db();
  return d.transaction((tx) => {
    const known = new Set(tx.select({ thai: words.thai }).from(words).all().map((w) => w.thai));
    const before = tx.select({ n: sql<number>`count(*)` }).from(sentences).get()?.n ?? 0;
    const skipped: string[] = [];
    for (const s of entries) {
      if (!s.words.every((w) => known.has(w))) {
        skipped.push(s.thai);
        continue;
      }
      const content = {
        english: s.english, speaker: s.speaker, tokens: s.tokens, paiboon: s.paiboon, words: s.words, batch: s.batch,
        audioFile: audio[`${s.speaker}:${s.thai}`] ?? null,
      };
      tx.insert(sentences).values({ thai: s.thai, ...content })
        .onConflictDoUpdate({ target: sentences.thai, set: { ...content, updatedAt: now } }).run();
    }
    const missing = tx
      .select({ id: sentences.id })
      .from(sentences)
      .leftJoin(cards, and(eq(cards.itemType, "sentence"), eq(cards.itemId, sentences.id), eq(cards.direction, "recognise")))
      .where(isNull(cards.id))
      .all();
    for (const { id } of missing) {
      const c = createEmptyCard(now);
      tx.insert(cards).values({
        itemType: "sentence", itemId: id, direction: "recognise", due: c.due, stability: c.stability,
        difficulty: c.difficulty, scheduledDays: c.scheduled_days, learningSteps: c.learning_steps,
        reps: c.reps, lapses: c.lapses, state: c.state, lastReview: null,
      }).onConflictDoNothing().run();
    }
    const after = tx.select({ n: sql<number>`count(*)` }).from(sentences).get()?.n ?? 0;
    return { sentences: after, inserted: after - before, cardsCreated: missing.length, skipped };
  });
}
