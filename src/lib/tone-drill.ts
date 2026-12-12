import { letterReviewQuestion, unitItems, type MCQ } from "@/lib/lessons";
import { seeded, shuffle } from "@/lib/random";
import { dayStart } from "@/lib/srs";

export const DRILL_SIZE = 5;

/**
 * The daily one-minute tone drill (owner, 2026-12-12): hear a syllable,
 * pick its tone. Recorded syllables from the tone-listening unit, asked with
 * that unit's own question, a new five each day and each round. Practice
 * only: nothing is saved, so it never touches the review or the mistake log.
 */
export function toneDrill(now: Date, round: number): MCQ[] {
  const day = Math.floor(dayStart(now).getTime() / 86_400_000);
  const rand = seeded(day * 1000 + round);
  const keys = shuffle(unitItems("u10").map((i) => i.key), rand).slice(0, DRILL_SIZE);
  return keys.map((k, i) => letterReviewQuestion(k, day * 7919 + round * 31 + i)).filter((q): q is MCQ => q !== null);
}
