"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { playDone } from "@/components/exercise/sound";

/** "Done for today": a short celebration, one character line, then a clear end. No streak pressure. */
export function Finish({ line, done, correct, later, streak }: {
  line: { thai: string; english: string; paiboon: string; name: string; role: string; audio: string | null };
  done: number;
  correct: number;
  later: number;
  streak: number;
}) {
  const [roman, setRoman] = useState(false);
  const voice = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (done > 0) playDone();
    // The character speaks once the celebration chime has finished.
    const t = setTimeout(() => voice.current?.play().catch(() => {}), done > 0 ? 700 : 0);
    return () => clearTimeout(t);
  }, [done]);
  const accuracy = done ? Math.round((correct / done) * 100) : null;
  return (
    <div className="mt-10 w-full max-w-md text-center">
      <h1 className="text-2xl font-bold">{done > 0 ? "Done for today" : "Nothing due right now"}</h1>
      <div className="mt-8 rounded-2xl border-2 border-zinc-200 p-5 dark:border-zinc-800">
        <p className="text-sm text-zinc-500">{line.name}, {line.role}</p>
        <div className="mt-2 flex items-center justify-center gap-3">
          <p lang="th" className="font-[family-name:var(--font-thai)] text-3xl">{line.thai}</p>
          {line.audio && (
            <>
              <audio ref={voice} preload="auto" src={`/audio/${line.audio}`} />
              <button onClick={() => voice.current?.play()} aria-label={`Hear ${line.name}`}
                className="rounded-xl border-2 border-b-4 border-sky-300 px-3 py-1 text-sky-600">▶</button>
            </>
          )}
        </div>
        <p className="mt-1 text-sm text-zinc-500">
          {roman ? line.paiboon : <button onClick={() => setRoman(true)} className="underline">show romanisation</button>}
        </p>
        <p className="mt-2">{line.english}</p>
      </div>
      {done > 0 && (
        <div className="mt-6 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border-2 border-sky-200 p-3 dark:border-sky-900">
            <p className="text-2xl font-bold">{done}</p><p className="text-xs text-zinc-500">answered today</p>
          </div>
          <div className="rounded-2xl border-2 border-emerald-200 p-3 dark:border-emerald-900">
            <p className="text-2xl font-bold">{accuracy}%</p><p className="text-xs text-zinc-500">right</p>
          </div>
        </div>
      )}
      {streak > 0 && <p className="mt-6 text-lg font-bold text-amber-600">{streak}-day streak</p>}
      {later > 0 && <p className="mt-4 text-sm text-zinc-500">{later} card{later === 1 ? " comes" : "s come"} back later today.</p>}
      <div className="mt-8 flex justify-center gap-4 text-sm">
        <Link href="/" className="rounded-2xl bg-emerald-600 px-6 py-3 font-bold text-white">Home</Link>
        <Link href="/learn" className="rounded-2xl border-2 border-b-4 border-zinc-300 px-6 py-3 font-bold dark:border-zinc-700">Lessons</Link>
      </div>
    </div>
  );
}
