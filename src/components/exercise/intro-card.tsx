"use client";

import { useEffect, useRef } from "react";
import type { IntroQ } from "@/lib/lessons";

/** A new letter or vowel, shown and heard before any question about it. Not graded. */
export function IntroCard({ q, onContinue }: { q: IntroQ; onContinue: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    audio.current?.play().catch(() => {});
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") onContinue();
      if (e.key === " ") {
        e.preventDefault();
        audio.current?.play().catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [q.id, onContinue]);
  return (
    <div className="w-full max-w-md text-center">
      <p className="text-sm font-bold uppercase tracking-wide text-sky-600">{q.label ?? (q.name ? "New letter" : "New vowel")}</p>
      <p lang="th" className="mt-6 font-[family-name:var(--font-thai)] text-8xl leading-tight">{q.big}</p>
      {q.name && <p lang="th" className="mt-2 font-[family-name:var(--font-thai)] text-3xl">{q.name}</p>}
      <p className="mt-2 text-2xl font-medium">{q.paiboon}</p>
      {q.meaning && <p className="text-zinc-500">&ldquo;{q.meaning}&rdquo;</p>}
      {q.audio && (
        <>
          <audio ref={audio} preload="auto" src={`/audio/${q.audio}`} />
          <button onClick={() => audio.current?.play()} aria-label="Play again"
            className="mt-5 rounded-2xl border-2 border-b-4 border-sky-300 px-6 py-3 text-2xl text-sky-600">▶</button>
        </>
      )}
      <ul className="mt-6 space-y-1 text-sm text-zinc-600 dark:text-zinc-400">
        {q.facts.map((f) => <li key={f}>{f}</li>)}
      </ul>
      <button autoFocus onClick={onContinue} className="mt-8 w-full rounded-2xl bg-emerald-600 py-3 font-bold text-white">Got it</button>
    </div>
  );
}
