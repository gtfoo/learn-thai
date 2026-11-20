import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// Phase 1 tables only. Sentences, exercises and mistakes arrive in later
// phases as new migrations, so nothing here is speculative.

/** One syllable as the pronunciation pipeline describes it. */
export type Syllable = {
  // null when the rule-based splitter could not align with the model's
  // syllables (most hidden-vowel words); never guessed.
  thai: string | null;
  paiboon: string;
  tone: "mid" | "low" | "falling" | "high" | "rising";
  long: boolean;
  live: boolean;
  consonantClass: "high" | "mid" | "low" | null;
};

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" }).notNull().default(sql`(unixepoch() * 1000)`);

export const words = sqliteTable("words", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // The content key: the startup import upserts by this and nothing else.
  thai: text("thai").notNull().unique(),
  english: text("english").notNull(),
  paiboon: text("paiboon").notNull(),
  syllables: text("syllables", { mode: "json" }).$type<Syllable[]>().notNull(),
  tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  // Learning state. Owned by the app, never by the content import.
  status: text("status", { enum: ["new", "learning", "known"] }).notNull().default("new"),
  audioFile: text("audio_file"),
  // Set when a word lesson that teaches this word is passed: the daily review
  // then starts these new words before the rest (src/lib/srs.ts).
  introducedAt: integer("introduced_at", { mode: "timestamp_ms" }),
  source: text("source").notNull().default("seed"),
  createdAt: createdAt(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(sql`(unixepoch() * 1000)`),
});

// One card per (item, direction). Every field of a ts-fsrs v6 Card is stored,
// including learning_steps, scheduled_days and last_review, which the build
// plan's list omitted. A partial card cannot be fed back to the scheduler.
export const cards = sqliteTable(
  "cards",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    itemType: text("item_type", { enum: ["word", "letter", "sentence"] }).notNull(),
    itemId: integer("item_id").notNull(),
    direction: text("direction", { enum: ["recognise", "produce"] }).notNull().default("recognise"),
    due: integer("due", { mode: "timestamp_ms" }).notNull(),
    stability: real("stability").notNull(),
    difficulty: real("difficulty").notNull(),
    scheduledDays: integer("scheduled_days").notNull(),
    learningSteps: integer("learning_steps").notNull(),
    reps: integer("reps").notNull(),
    lapses: integer("lapses").notNull(),
    state: integer("state").notNull(), // ts-fsrs State: 0 New, 1 Learning, 2 Review, 3 Relearning
    lastReview: integer("last_review", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("cards_item_direction").on(t.itemType, t.itemId, t.direction),
    index("cards_due").on(t.due),
  ],
);

// Raw history, mirroring the ts-fsrs ReviewLog, so FSRS can be re-tuned later.
export const reviews = sqliteTable(
  "reviews",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    cardId: integer("card_id").notNull().references(() => cards.id),
    rating: integer("rating").notNull(), // ts-fsrs Rating: 1 Again .. 4 Easy
    state: integer("state").notNull(),
    due: integer("due", { mode: "timestamp_ms" }).notNull(),
    stability: real("stability").notNull(),
    difficulty: real("difficulty").notNull(),
    scheduledDays: integer("scheduled_days").notNull(),
    learningSteps: integer("learning_steps").notNull(),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }).notNull(),
    responseMs: integer("response_ms"),
    // What the learner chose, when it was wrong, for the build plan's mistake
    // log (Phase 4). Null for a right answer or a self-rated card.
    answer: text("answer"),
  },
  (t) => [index("reviews_card").on(t.cardId)],
);

// ---------------------------------------------------------------- sign-in
// Auth.js tables for one owner: magic-link tokens, the owner's user row, and
// passkeys. Sessions are JWTs, so there is no sessions table. Shapes follow
// the sibling apps (indie-degree, 1-percent-more-fluent), which read them
// with raw SQL through src/server/auth-adapter.ts.

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").unique(),
  name: text("name"),
  image: text("image"),
  emailVerified: text("email_verified"),
  createdAt: text("created_at").notNull(),
});

export const accounts = sqliteTable(
  "accounts",
  {
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    type: text("type").notNull(),
  },
  (t) => [uniqueIndex("accounts_provider").on(t.provider, t.providerAccountId)],
);

export const verificationTokens = sqliteTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: text("expires").notNull(),
  },
  (t) => [uniqueIndex("verification_tokens_pair").on(t.identifier, t.token)],
);

export const authenticators = sqliteTable("authenticators", {
  credentialId: text("credential_id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  providerAccountId: text("provider_account_id").notNull(),
  credentialPublicKey: text("credential_public_key").notNull(),
  // Bumped by the authenticator on each use; going backwards means a cloned credential.
  counter: integer("counter").notNull(),
  credentialDeviceType: text("credential_device_type").notNull(),
  credentialBackedUp: integer("credential_backed_up").notNull(),
  transports: text("transports"),
  createdAt: text("created_at").notNull(),
});

// ---------------------------------------------------------------- script refresher
// Letters and vowel forms from content/script.json (verified by
// pipeline/script.py). Imported like words: upsert by key, never learning state.
export const letters = sqliteTable("letters", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull().unique(), // "ก", or "v:◌า:long" for a vowel form
  kind: text("kind", { enum: ["consonant", "vowel", "mark", "livedead", "rule", "listen"] }).notNull(),
  data: text("data", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  createdAt: createdAt(),
});

// One row per lesson the learner has tried. `attempts` seeds the questions,
// so the server regenerates exactly what was shown and grades it itself.
export const lessonProgress = sqliteTable("lesson_progress", {
  lessonId: text("lesson_id").primaryKey(),
  attempts: integer("attempts").notNull().default(0),
  best: integer("best").notNull().default(0),
  last: integer("last").notNull().default(0),
  total: integer("total").notNull().default(0),
  passed: integer("passed", { mode: "boolean" }).notNull().default(false),
  completedAt: integer("completed_at", { mode: "timestamp_ms" }),
});

// One row per learner day (Asia/Singapore) with anything done, for the
// forgiving streak and the weekly goal. Written in the same transaction as
// the review or lesson it counts, so a day cannot be counted without one.
export const activity = sqliteTable("activity", {
  day: text("day").primaryKey(), // YYYY-MM-DD in the learner's time zone
  reviews: integer("reviews").notNull().default(0),
  lessons: integer("lessons").notNull().default(0),
});

// ---------------------------------------------------------------- sentences
// From content/sentences.json, which pipeline/validate.py builds: every token
// a verified seed word, particles matching the speaker. Imported like words:
// upsert by `thai`, content fields only, never learning state, never deleted.
export const sentences = sqliteTable("sentences", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  thai: text("thai").notNull().unique(),
  english: text("english").notNull(),
  speaker: text("speaker").notNull(),
  tokens: text("tokens", { mode: "json" }).$type<string[]>().notNull(),
  paiboon: text("paiboon").notNull(),
  words: text("words", { mode: "json" }).$type<string[]>().notNull(), // distinct seed words it uses
  audioFile: text("audio_file"),
  batch: text("batch").notNull(),
  createdAt: createdAt(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(sql`(unixepoch() * 1000)`),
});

// ---------------------------------------------------------------- mistakes
// The build plan's mistake log (Phase 4): one row per wrong answer, in a
// review or a lesson, classified by what kind of mistake it was. Written in
// the same transaction as the answer. `cleared` is set when the item is
// later answered right in weak-spot practice, so practice moves on.
export const mistakes = sqliteTable(
  "mistakes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    at: integer("at", { mode: "timestamp_ms" }).notNull(),
    source: text("source", { enum: ["review", "lesson", "practice"] }).notNull(),
    itemType: text("item_type", { enum: ["word", "letter", "sentence"] }).notNull(),
    itemKey: text("item_key").notNull(), // word or sentence thai, or a letter key
    category: text("category").notNull(), // tones | vowels | consonants | words | sentences
    kind: text("kind").notNull(), // e.g. "vowel length", "tone rule", "word order"
    expected: text("expected"),
    given: text("given"),
    cleared: integer("cleared", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [index("mistakes_item").on(t.itemType, t.itemKey), index("mistakes_at").on(t.at)],
);

// Phase 5, speaking. A practice log, not a schedule: speaking never moves a
// card's FSRS state, and it never enters the mistake log, whose items are
// practised by meaning and would be the wrong drill for a spoken miss.
export const speakingAttempts = sqliteTable(
  "speaking_attempts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    at: integer("at", { mode: "timestamp_ms" }).notNull(),
    mode: text("mode", { enum: ["say", "tone"] }).notNull(),
    itemType: text("item_type", { enum: ["word", "sentence"] }).notNull(),
    itemKey: text("item_key").notNull(),
    strictness: text("strictness", { enum: ["relaxed", "normal", "strict"] }).notNull(),
    target: text("target").notNull(), // the Thai for say; the tone for tone
    heard: text("heard"), // the best transcript, or the closest tone
    score: real("score").notNull(), // 0..1
    distance: real("distance"), // tone only: semitones from the voice's curve
    passed: integer("passed", { mode: "boolean" }).notNull(),
  },
  (t) => [index("speaking_at").on(t.at)],
);

/** Small owner settings, one row per key (strictness so far). */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
