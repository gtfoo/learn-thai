import dialoguesJson from "../../content/dialogues.json";
import characters from "../../content/characters.json";
import { db } from "@/lib/db";
import { SPOKEN_MANIFEST } from "@/lib/content";
import { pathState } from "@/lib/path";
import { recordActivity } from "@/lib/streak";

// One conversation per word unit, unlocked when the unit is done (owner,
// 2026-12-08; the build plan's unit rewards). Lines are verified by
// pipeline/dialogues.py and voiced by their speakers (pipeline/audio.py
// spoken). The page shows each answer at once (nothing but the day's
// activity is saved, so there is nothing to forge); the summary is graded here.

type Line = { speaker: string; thai: string; english: string; paiboon: string };
type Dialogue = { unit: string; title: string; lines: Line[]; questions: { q: string; options: string[]; answer: string }[] };
const DIALOGUES = dialoguesJson as unknown as Dialogue[];
const CAST = Object.fromEntries((characters.characters as { id: string; english: string; thai: string }[]).map((c) => [c.id, c]));

export type DialogueView = {
  unit: string; title: string;
  lines: (Line & { name: string; audio: string | null })[];
  questions: { q: string; options: string[]; answer: string }[];
};

export function dialogueFor(unit: string): DialogueView | null {
  const d = DIALOGUES.find((x) => x.unit === unit);
  if (!d) return null;
  return {
    unit: d.unit, title: d.title,
    lines: d.lines.map((l) => ({ ...l, name: CAST[l.speaker]?.english ?? l.speaker, audio: SPOKEN_MANIFEST[`${l.speaker}:${l.thai}`] ?? null })),
    questions: d.questions,
  };
}

/** Open once its unit is done: passed by its lessons or its test-out. */
export function dialogueOpen(unit: string): boolean {
  return pathState().some((u) => u.id === unit && u.known);
}

export function dialogueList(): { unit: string; title: string }[] {
  return DIALOGUES.map(({ unit, title }) => ({ unit, title }));
}

/** Grade the answers; count the day. Practice: no cards, no mistakes. */
export function gradeDialogue(unit: string, chosen: string[], now = new Date()) {
  const d = DIALOGUES.find((x) => x.unit === unit);
  if (!d) throw new Error("no such dialogue");
  if (!dialogueOpen(unit)) throw new Error("dialogue is locked");
  const results = d.questions.map((q, i) => ({ q: q.q, answer: q.answer, correct: chosen[i] === q.answer }));
  db().transaction((tx) => recordActivity(tx, now, "lesson"));
  return { right: results.filter((r) => r.correct).length, total: results.length, results };
}
