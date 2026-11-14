"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { MultipleChoice } from "@/components/exercise/multiple-choice";
import { answerWord } from "./actions";

export type CardView = {
  cardId: number;
  isNew: boolean;
  thai: string;
  english: string;
  paiboon: string;
  tones: string;
  audioFile: string | null;
  options: string[];
};

/**
 * One word, tap-to-answer: the Thai (and its audio), then four meanings.
 * Feedback is instant and local; the server re-grades the choice from the
 * database and saves it while the learner reads the feedback. Continue asks
 * the server for the next card.
 */
export function ReviewCard({ card }: { card: CardView }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [showRoman, setShowRoman] = useState(false);
  const shownAt = useRef(0);
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    shownAt.current = performance.now();
    audio.current?.play().catch(() => {});
  }, [card.cardId]);

  return (
    <div className="w-full max-w-md">
      <p className="text-sm font-bold uppercase tracking-wide text-zinc-500">
        {card.isNew ? <span className="text-sky-600">New word · </span> : null}What does this mean?
      </p>
      <div className="my-6 flex items-center justify-center gap-3">
        <p lang="th" className="font-[family-name:var(--font-thai)] text-6xl leading-tight">{card.thai}</p>
        {card.audioFile && (
          <button onClick={() => audio.current?.play()} aria-label="Play" className="rounded-xl border-2 border-b-4 border-sky-300 px-3 py-2 text-sky-600">
            ▶
          </button>
        )}
      </div>
      {card.audioFile && <audio ref={audio} preload="auto" src={`/audio/${card.audioFile}`} />}
      <p className="mb-4 text-center text-sm text-zinc-500">
        {showRoman ? (
          <>{card.paiboon} <span className="text-xs">({card.tones})</span></>
        ) : (
          <button onClick={() => setShowRoman(true)} className="underline">show romanisation</button>
        )}
      </p>
      <MultipleChoice
        options={card.options.map((o) => ({ id: o, label: o }))}
        correctId={card.english}
        onAnswer={(id) => {
          const ms = performance.now() - shownAt.current;
          start(async () => {
            try {
              await answerWord(card.cardId, id, ms);
            } catch {
              setError("That answer did not save. It will come back.");
            }
          });
        }}
        onContinue={() => router.refresh()}
      />
      {error && <p className="mt-4 text-sm text-rose-600">{error}</p>}
    </div>
  );
}
