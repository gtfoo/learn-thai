"use client";

import Link from "next/link";
import { useEffect } from "react";
import { playDone } from "@/components/exercise/sound";

/**
 * The end of one sitting. The rest of the day's cards wait without penalty:
 * FSRS schedules from when a card is answered, so stopping here costs nothing.
 */
export function Break({ answered, left, size }: { answered: number; left: number; size: number }) {
  useEffect(() => playDone(), []);
  const next = Math.min(size, left);
  return (
    <div className="mt-10 w-full max-w-md text-center">
      <h1 className="text-2xl font-bold">Round done</h1>
      <p className="mt-3 text-zinc-500">
        {answered} cards answered. {left} more {left === 1 ? "is" : "are"} waiting today. Stopping here is fine: they keep until you come back.
      </p>
      <div className="mt-8 flex flex-col gap-3">
        {/* No ?from=, so the page starts a fresh sitting. */}
        <Link href="/review" className="rounded-2xl bg-emerald-600 px-6 py-3 font-bold text-white">
          Another {next} card{next === 1 ? "" : "s"}
        </Link>
        <Link href="/" className="rounded-2xl border-2 border-b-4 border-zinc-300 px-6 py-3 font-bold dark:border-zinc-700">Stop for now</Link>
      </div>
    </div>
  );
}
