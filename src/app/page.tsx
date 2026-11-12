import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { State } from "ts-fsrs";
import { ReviewCard } from "@/app/review/card";
import { session } from "@/lib/srs";

const TONE = { mid: "mid", low: "low", falling: "falling", high: "high", rising: "rising" } as const;

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center gap-6 px-4 py-10">
      <header className="flex w-full max-w-md items-baseline justify-between">
        <h1 className="text-lg font-semibold">Today</h1>
        <Link href="/words" className="text-sm text-zinc-600 underline dark:text-zinc-400">
          Your words
        </Link>
      </header>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading today&apos;s cards…</p>}>
        <Today />
      </Suspense>
    </main>
  );
}

// Per request: the queue depends on the clock and on the last rating.
async function Today() {
  await connection();
  const s = session();

  if (!s.next) {
    return (
      <div className="mt-16 max-w-md text-center">
        <p lang="th" className="font-[family-name:var(--font-thai)] text-4xl">
          เก่งมาก
        </p>
        <h2 className="mt-4 text-xl font-semibold">Done for today</h2>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          {s.doneToday} review{s.doneToday === 1 ? "" : "s"} today.
          {s.laterToday > 0 && ` ${s.laterToday} card${s.laterToday === 1 ? " comes" : "s come"} back later today.`}
        </p>
      </div>
    );
  }

  const { card, word } = s.next;
  return (
    <>
      <p className="text-sm text-zinc-500">
        {s.due} due · {s.newLeft} new left today
      </p>
      <ReviewCard
        key={card.id}
        card={{
          cardId: card.id,
          isNew: card.state === State.New,
          thai: word.thai,
          english: word.english,
          paiboon: word.paiboon,
          tones: word.syllables.map((x) => TONE[x.tone]).join(", "),
          audioFile: word.audioFile,
        }}
      />
    </>
  );
}
