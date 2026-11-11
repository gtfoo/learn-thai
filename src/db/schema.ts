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
    itemType: text("item_type", { enum: ["word"] }).notNull(),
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
  },
  (t) => [index("reviews_card").on(t.cardId)],
);
