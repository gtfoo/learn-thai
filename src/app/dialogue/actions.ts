"use server";

import { requireOwner } from "@/auth";
import { gradeDialogue } from "@/lib/dialogues";

// Public POST endpoint: owner first, then shape checks; graded from the content.
export async function answerDialogue(unit: string, chosen: unknown) {
  await requireOwner();
  if (typeof unit !== "string" || !/^w\d{1,2}$/.test(unit)) throw new Error("bad dialogue");
  if (!Array.isArray(chosen) || chosen.length > 10 || !chosen.every((c) => typeof c === "string" && c.length <= 200)) throw new Error("bad answers");
  return gradeDialogue(unit, chosen);
}
