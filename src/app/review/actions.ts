"use server";

import { refresh } from "next/cache";
import type { Grade } from "ts-fsrs";
import { grade } from "@/lib/srs";

// The only write the review screen makes. Everything a client sends is
// checked here, since a Server Action is a public POST endpoint (behind
// the site login, but still a request anyone logged in can craft).
export async function rate(cardId: number, rating: number, responseMs: number): Promise<void> {
  if (!Number.isInteger(cardId) || cardId <= 0) throw new Error("bad card");
  if (![1, 2, 3, 4].includes(rating)) throw new Error("bad rating");
  const ms = Number.isFinite(responseMs) && responseMs >= 0 && responseMs < 3_600_000 ? responseMs : null;
  grade(cardId, rating as Grade, ms);
  refresh(); // the next card renders from the server
}
