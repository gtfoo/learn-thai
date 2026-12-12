"use client";

import Link from "next/link";
import { useState } from "react";
import { ProgressBar } from "@/components/exercise/progress";
import { QuestionCard } from "@/components/exercise/question-card";
import { playDone } from "@/components/exercise/sound";
import type { MCQ } from "@/lib/lessons";

export function ToneDrillRunner({ round, questions }: { round: number; questions: MCQ[] }) {
  const [i, setI] = useState(0);
  const [right, setRight] = useState(0);
  if (i >= questions.length) {
    return (
      <div className="mt-10 w-full max-w-md text-center">
        <h1 className="text-2xl font-bold">{right} of {questions.length} tones</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">Practice only: nothing here changes your reviews.</p>
        <div className="mt-8 flex flex-col gap-3">
          <Link href={`/tones?n=${round + 1}`} className="rounded-2xl bg-emerald-600 px-6 py-3 font-bold text-white">Another five</Link>
          <Link href="/learn" className="rounded-2xl border-2 border-b-4 border-zinc-300 px-6 py-3 font-bold dark:border-zinc-700">The tone units</Link>
          <Link href="/" className="text-sm text-zinc-500 underline">Home</Link>
        </div>
      </div>
    );
  }
  const q = questions[i];
  return (
    <>
      <header className="flex w-full max-w-md items-center gap-4">
        <Link href="/" aria-label="Leave" className="text-2xl text-zinc-400">✕</Link>
        <ProgressBar value={i / questions.length} />
      </header>
      <p className="w-full max-w-md text-xs font-bold uppercase tracking-wide text-violet-600">One-minute tone drill</p>
      <QuestionCard key={q.id} q={q}
        onAnswer={(_, ok) => { if (ok) setRight((r) => r + 1); }}
        onContinue={() => { if (i + 1 === questions.length) playDone(); setI(i + 1); }} />
    </>
  );
}
