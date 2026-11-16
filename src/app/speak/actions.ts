"use server";

import { requireOwner } from "@/auth";
import type { Strictness } from "@/lib/pitch";
import { saveSay, saveTone, setStrictness, STRICTNESS } from "@/lib/speaking";

// Public POST endpoints: owner first, then shape checks. The page sends what
// the recogniser heard, or your raw pitch frames; every score is computed on
// the server from those.
export async function answerSay(itemType: string, thai: string, alternatives: unknown) {
  await requireOwner();
  if (itemType !== "word" && itemType !== "sentence") throw new Error("bad item");
  if (typeof thai !== "string" || !thai || thai.length > 120) throw new Error("bad item");
  if (!Array.isArray(alternatives) || alternatives.length > 10 || !alternatives.every((a) => typeof a === "string" && a.length <= 200)) throw new Error("bad transcript");
  return saveSay(itemType, thai, alternatives);
}

export async function answerTone(thai: string, hz: unknown) {
  await requireOwner();
  if (typeof thai !== "string" || !thai || thai.length > 40) throw new Error("bad item");
  if (!Array.isArray(hz) || hz.length > 600 || !hz.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1000)) throw new Error("bad pitch");
  return saveTone(thai, hz);
}

export async function changeStrictness(level: string) {
  await requireOwner();
  if (!STRICTNESS.includes(level as Strictness)) throw new Error("bad strictness");
  setStrictness(level as Strictness);
}
