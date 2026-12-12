"use client";

import { useEffect, useRef } from "react";
import type { PairQ } from "@/lib/lessons";

/** Two letters that look alike, side by side, each with its name to hear. Not graded. */
export function PairCard({ q, onContinue }: { q: PairQ; onContinue: () => void }) {
  const player = useRef<HTMLAudioElement | null>(null);
  const play = (f: string) => {
    player.current?.pause();
    player.current = new Audio(`/audio/${f}`);
    player.current.play().catch(() => {});
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Enter") onContinue(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onContinue]);
  return (
    <div className="w-full max-w-md text-center">
      <p className="text-sm font-bold uppercase tracking-wide text-sky-600">Lookalikes</p>
      <p className="mt-2 text-sm text-zinc-500">Look at what is different, then tap each to hear its name.</p>
      <div className="mt-6 grid grid-cols-2 gap-3">
        {q.letters.map((l) => (
          <button key={l.letter} type="button" onClick={() => l.audio && play(l.audio)} disabled={!l.audio}
            className="rounded-2xl border-2 border-b-4 border-zinc-200 p-4 dark:border-zinc-800">
            <span lang="th" className="block font-[family-name:var(--font-thai)] text-8xl leading-tight">{l.letter}</span>
            <span className="mt-2 block font-medium">{l.paiboon}</span>
            <span className="block text-sm text-zinc-500">&ldquo;{l.meaning}&rdquo; {l.audio && "▶"}</span>
          </button>
        ))}
      </div>
      <button autoFocus onClick={onContinue} className="mt-8 w-full rounded-2xl bg-emerald-600 py-3 font-bold text-white">Got it</button>
    </div>
  );
}
