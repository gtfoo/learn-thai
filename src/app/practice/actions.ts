"use server";

import { requireOwner } from "@/auth";
import { gradePractice } from "@/lib/practice";

// Public POST endpoint: owner first, then shape checks; the question is
// regenerated on the server from (item, seed) and graded there.
export async function answerPractice(itemType: string, itemKey: string, seed: number, chosen: string) {
  await requireOwner();
  if (itemType !== "word" && itemType !== "letter" && itemType !== "sentence") throw new Error("bad item");
  if (typeof itemKey !== "string" || !itemKey || itemKey.length > 120) throw new Error("bad item");
  if (!Number.isInteger(seed) || seed < 0) throw new Error("bad seed");
  if (typeof chosen !== "string" || chosen.length > 300) throw new Error("bad answer");
  return gradePractice(itemType, itemKey, seed, chosen);
}
