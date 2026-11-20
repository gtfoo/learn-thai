"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ProgressBar } from "@/components/exercise/progress";
import { QuestionCard } from "@/components/exercise/question-card";
import { playDone } from "@/components/exercise/sound";
import type { PracticeCard } from "@/lib/practice";
import { answerPractice } from "./actions";

export function PracticeRunner({ cards }: { cards: PracticeCard[] }) {
  const [i, setI] = useState(0);
  const [right, setRight] = useState(0);
  const [done, setDone] = useState(false);
  const [, start] = useTransition();

  if (done) {
    return (
      <div className="mt-10 w-full max-w-md text-center">
        <h1 className="text-2xl font-bold">Practice done</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">{Math.min(right, cards.length)} of {cards.length} right. The ones you got right won&apos;t come up here again until you miss them.</p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/" className="rounded-2xl bg-emerald-600 px-6 py-3 font-bold text-white">Home</Link>
          <Link href="/stats" className="rounded-2xl border-2 border-b-4 border-zinc-300 px-6 py-3 font-bold dark:border-zinc-700">Your stats</Link>
        </div>
      </div>
    );
  }
  const c = cards[i];
  return (
    <>
      <header className="mb-6 flex w-full max-w-md items-center gap-4">
        <Link href="/" aria-label="Leave practice" className="text-2xl text-zinc-400">✕</Link>
        <ProgressBar value={i / cards.length} />
      </header>
      <p className="mb-4 w-full max-w-md text-xs font-bold uppercase tracking-wide text-amber-600">Weak-spot practice</p>
      <QuestionCard
        key={`${c.itemKey}.${c.seed}`}
        q={c.q}
        onAnswer={(chosen, ok) => {
          if (ok) setRight((r) => r + 1);
          start(async () => {
            await answerPractice(c.itemType, c.itemKey, c.seed, chosen).catch(() => {});
          });
        }}
        onContinue={() => {
          if (i + 1 < cards.length) setI(i + 1);
          else {
            setDone(true);
            playDone();
          }
        }}
      />
    </>
  );
}
