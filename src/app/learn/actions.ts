"use server";

import { requireOwner } from "@/auth";
import type { Answer } from "@/lib/lessons";
import { submitLesson, type SubmitResult } from "@/lib/path";
import { streakNow } from "@/lib/streak";

// Public POST endpoint: owner first, then shape checks. Grading happens in
// submitLesson, from questions the server regenerates itself.
export async function submitLessonAction(lessonId: string, attempt: number, answers: Answer[]): Promise<SubmitResult & { streak: number }> {
  await requireOwner();
  if (typeof lessonId !== "string" || !/^[uwt]\d{1,2}\.(check|l\d{1,2})$/.test(lessonId)) throw new Error("bad lesson");
  if (!Number.isInteger(attempt) || attempt < 0) throw new Error("bad attempt");
  if (!Array.isArray(answers) || answers.length > 60) throw new Error("bad answers");
  const clean: Answer[] = answers.map((a) => {
    if (!a || typeof a.qid !== "string" || a.qid.length > 120) throw new Error("bad answer");
    const chosen = typeof a.chosen === "string" ? a.chosen.slice(0, 120) : undefined;
    const wrongKeys = Array.isArray(a.wrongKeys) ? a.wrongKeys.filter((k) => typeof k === "string").slice(0, 12) : undefined;
    const order = Array.isArray(a.order) ? a.order.filter((k) => typeof k === "string").map((k) => k.slice(0, 40)).slice(0, 12) : undefined;
    return { qid: a.qid, chosen, wrongKeys, order };
  });
  const r = submitLesson(lessonId, attempt, clean);
  return { ...r, streak: streakNow().days };
}
