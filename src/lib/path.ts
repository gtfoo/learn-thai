import { and, eq, inArray, isNull } from "drizzle-orm";
import { Rating, createEmptyCard } from "ts-fsrs";
import { cards, lessonProgress, letters, words } from "@/db/schema";
import { db } from "@/lib/db";
import {
  ALL_ITEMS, findLesson, gradeLesson, isRareLetter, letterReviewQuestion, unitLessons, UNITS, type Answer,
} from "@/lib/lessons";
import { grade } from "@/lib/srs";
import { recordActivity } from "@/lib/streak";
import { classifyQuestion, recordMistake } from "@/lib/mistakes";

/** Upsert every verified letter and vowel form. Content only: never cards or progress. */
export function importLetters(): number {
  const d = db();
  d.transaction((tx) => {
    for (const it of ALL_ITEMS()) {
      // Only script items: words and typing items live elsewhere.
      if (it.kind === "word" || it.kind === "read" || it.kind === "typeLetter" || it.kind === "typeWord" || it.kind === "typeSentence" || it.kind === "lookalike") continue;
      const data = (it.kind === "consonant" ? it.c : it.kind === "vowel" ? it.v : it.kind === "mark" ? { mark: it.mark } : it.e) as unknown as Record<string, unknown>;
      tx.insert(letters).values({ key: it.key, kind: it.kind, data })
        .onConflictDoUpdate({ target: letters.key, set: { kind: it.kind, data } }).run();
    }
  });
  return ALL_ITEMS().length;
}

type Progress = typeof lessonProgress.$inferSelect;

export type LessonState = { id: string; kind: "check" | "lesson"; index: number; available: boolean; passed: boolean; best: number; total: number };
export type UnitState = { id: string; title: string; track: string; comingIn?: string; available: boolean; known: boolean; viaCheck: boolean; lessons: LessonState[] };

export function pathState(): UnitState[] {
  const rows = new Map(db().select().from(lessonProgress).all().map((r) => [r.lessonId, r]));
  const out: UnitState[] = [];
  // Each track unlocks in its own order: the words units are not behind the script units.
  const prevKnownBy = new Map<string, boolean>();
  for (const u of UNITS) {
    const track = u.track ?? "script";
    const prevKnown = prevKnownBy.get(track) ?? true;
    const defs = unitLessons(u.id);
    const check = defs.find((l) => l.kind === "check");
    const viaCheck = Boolean(check && rows.get(check.id)?.passed);
    const lessonsDone = defs.filter((l) => l.kind === "lesson").every((l) => rows.get(l.id)?.passed);
    const known = defs.length > 0 && (viaCheck || lessonsDone);
    const available = !u.comingIn && (u.optional || prevKnown);
    let prevPassed = true;
    const lessons = defs.map((l) => {
      const r: Progress | undefined = rows.get(l.id);
      const ok = available && (l.kind === "check" || known || prevPassed);
      if (l.kind === "lesson") prevPassed = Boolean(r?.passed);
      return { id: l.id, kind: l.kind, index: l.index, available: ok, passed: Boolean(r?.passed), best: r?.best ?? 0, total: r?.total ?? 0 };
    });
    out.push({ id: u.id, title: u.title, track, comingIn: u.comingIn, available, known, viaCheck, lessons });
    // An optional unit is a side road: the track's order runs past it.
    if (!u.optional) prevKnownBy.set(track, known);
  }
  return out;
}

export function lessonAvailable(lessonId: string): boolean {
  return pathState().some((u) => u.lessons.some((l) => l.id === lessonId && l.available));
}

export function currentAttempt(lessonId: string): number {
  return db().select().from(lessonProgress).where(eq(lessonProgress.lessonId, lessonId)).get()?.attempts ?? 0;
}

export type SubmitResult = { right: number; total: number; passed: boolean; missed: string[]; newCards: number };

/**
 * Grade a finished lesson on the server. The attempt must be the one the
 * server holds, so questions are regenerated exactly as shown; a locked
 * lesson is refused. Missed letters get a review card, once only: the
 * (item, direction) unique index makes a second miss a no-op.
 */
export function submitLesson(lessonId: string, attempt: number, answers: Answer[], now = new Date()): SubmitResult {
  if (!findLesson(lessonId)) throw new Error("no such lesson");
  if (!lessonAvailable(lessonId)) throw new Error("lesson is locked");
  if (attempt !== currentAttempt(lessonId)) throw new Error("stale attempt");
  const g = gradeLesson(lessonId, attempt, answers);
  return db().transaction((tx) => {
    const prev = tx.select().from(lessonProgress).where(eq(lessonProgress.lessonId, lessonId)).get();
    const row = {
      attempts: attempt + 1,
      best: Math.max(prev?.best ?? 0, g.right),
      last: g.right,
      total: g.total,
      passed: Boolean(prev?.passed) || g.passed,
      completedAt: g.passed ? now : (prev?.completedAt ?? null),
    };
    tx.insert(lessonProgress).values({ lessonId, ...row }).onConflictDoUpdate({ target: lessonProgress.lessonId, set: row }).run();
    recordActivity(tx, now, "lesson");
    for (const w of g.wrong) {
      // Word lessons log words (practised by meaning) and sentences; script lessons log letters.
      if (w.itemKey.startsWith("w:")) {
        const hear = w.q.kind === "mc" && w.q.id.endsWith(".hear");
        recordMistake(tx, { at: now, source: "lesson", itemType: "word", itemKey: w.itemKey.slice(2), expected: w.q.kind === "mc" ? w.q.answerId : w.q.kind === "type" ? w.q.answer : null, given: w.chosen ?? null, category: "words", kind: w.q.kind === "type" ? "spelling (typed)" : hear ? "word by ear" : w.q.kind === "match" ? "word meaning (match)" : "word meaning" });
        continue;
      }
      if (w.itemKey.startsWith("r:")) {
        // A wrong reading is a tone or a vowel length: the distractors change only one of them.
        const bare = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "");
        const expected = w.q.kind === "mc" ? w.q.answerId : "";
        const tone = Boolean(w.chosen) && bare(w.chosen!) === bare(expected);
        recordMistake(tx, { at: now, source: "lesson", itemType: "word", itemKey: w.itemKey.slice(2), expected, given: w.chosen ?? null, category: tone ? "tones" : "vowels", kind: tone ? "tone (reading)" : "vowel length (reading)" });
        continue;
      }
      if (w.itemKey.startsWith("s:")) {
        recordMistake(tx, { at: now, source: "lesson", itemType: "sentence", itemKey: w.itemKey.slice(2), expected: w.q.kind === "tiles" ? w.q.answer.join(" ") : w.q.kind === "type" ? w.q.answer : null, given: w.chosen ?? null, category: "sentences", kind: w.q.kind === "type" ? "spelling (typed)" : "word order" });
        continue;
      }
      const c = w.q.kind === "mc" ? classifyQuestion(w.q, w.chosen)
        : w.q.kind === "type" ? { category: "consonants" as const, kind: "spelling (typed)" }
        : { category: "consonants" as const, kind: "letter meaning" };
      recordMistake(tx, { at: now, source: "lesson", itemType: "letter", itemKey: w.itemKey, expected: w.q.kind === "mc" ? w.q.answerId : w.q.kind === "type" ? w.q.answer : null, given: w.chosen ?? null, ...c });
    }
    // A passed word lesson introduces its words: the daily review starts them first.
    const lesson = findLesson(lessonId)!;
    if (g.passed && lesson.kind === "lesson") {
      const ws = lesson.itemKeys.filter((k) => k.startsWith("w:")).map((k) => k.slice(2));
      if (ws.length) tx.update(words).set({ introducedAt: now }).where(and(inArray(words.thai, ws), isNull(words.introducedAt))).run();
    }
    let newCards = 0;
    for (const key of g.missed) {
      if (isRareLetter(key)) continue; // logged as a mistake above, but asked less: no card
      const letter = tx.select().from(letters).where(eq(letters.key, key)).get();
      if (!letter) continue;
      const c = createEmptyCard(now);
      const r = tx.insert(cards).values({
        itemType: "letter", itemId: letter.id, direction: "recognise", due: c.due, stability: c.stability,
        difficulty: c.difficulty, scheduledDays: c.scheduled_days, learningSteps: c.learning_steps,
        reps: c.reps, lapses: c.lapses, state: c.state, lastReview: null,
      }).onConflictDoNothing().run();
      newCards += r.changes;
    }
    return { right: g.right, total: g.total, passed: g.passed, missed: g.missed, newCards };
  });
}

/** Grade a letter card's answer in the daily review, regenerating its question on the server. */
export function gradeLetterAnswer(cardId: number, chosen: string, responseMs: number | null, now = new Date()) {
  const row = db().select().from(cards).innerJoin(letters, eq(letters.id, cards.itemId))
    .where(and(eq(cards.id, cardId), eq(cards.itemType, "letter"))).get();
  if (!row) throw new Error(`no letter card ${cardId}`);
  const q = letterReviewQuestion(row.letters.key, cardId * 7919 + row.cards.reps);
  if (!q) throw new Error(`letter ${row.letters.key} has no question`);
  const correct = chosen === q.answerId;
  const r = grade(cardId, correct ? Rating.Good : Rating.Again, responseMs, now, correct ? null : chosen.slice(0, 200),
    { ...classifyQuestion(q, chosen), itemKey: row.letters.key, expected: q.answerId });
  return { ...r, correct, expected: q.answerId };
}
