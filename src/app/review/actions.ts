"use server";

import { requireOwner } from "@/auth";
import { gradeWordAnswer, type AnswerResult } from "@/lib/exercise";
import { gradeLetterAnswer } from "@/lib/path";
import { gradeSentenceAnswer, type ExerciseType } from "@/lib/sentences";

// The review screen's only write. A Server Action is a public POST endpoint,
// so the owner check comes first (here, not only in the proxy) and every
// argument is validated. No refresh() here: the page shows its feedback
// first, and asks for the next card when the learner taps Continue.
export async function answerWord(cardId: number, chosen: string, responseMs: number): Promise<AnswerResult> {
  await requireOwner();
  if (!Number.isInteger(cardId) || cardId <= 0) throw new Error("bad card");
  if (typeof chosen !== "string" || !chosen.trim() || chosen.length > 500) throw new Error("bad answer");
  const ms = Number.isFinite(responseMs) && responseMs >= 0 && responseMs < 3_600_000 ? responseMs : null;
  return gradeWordAnswer(cardId, chosen, ms);
}

export async function answerLetter(cardId: number, chosen: string, responseMs: number) {
  await requireOwner();
  if (!Number.isInteger(cardId) || cardId <= 0) throw new Error("bad card");
  if (typeof chosen !== "string" || !chosen || chosen.length > 200) throw new Error("bad answer");
  const ms = Number.isFinite(responseMs) && responseMs >= 0 && responseMs < 3_600_000 ? responseMs : null;
  return gradeLetterAnswer(cardId, chosen, ms);
}

export async function answerSentence(cardId: number, type: ExerciseType, answer: string | string[], responseMs: number) {
  await requireOwner();
  if (!Number.isInteger(cardId) || cardId <= 0) throw new Error("bad card");
  if (type !== "translate" && type !== "tiles" && type !== "listen") throw new Error("bad exercise");
  const ok = typeof answer === "string" ? answer.length <= 300 : Array.isArray(answer) && answer.length <= 20 && answer.every((t) => typeof t === "string" && t.length <= 40);
  if (!ok) throw new Error("bad answer");
  const ms = Number.isFinite(responseMs) && responseMs >= 0 && responseMs < 3_600_000 ? responseMs : null;
  return gradeSentenceAnswer(cardId, type, answer, ms);
}
