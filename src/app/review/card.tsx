"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { rate } from "./actions";

export type CardView = {
  cardId: number;
  isNew: boolean;
  thai: string;
  english: string;
  paiboon: string;
  tones: string;
  audioFile: string | null;
};

const RATINGS = [
  { value: 1, label: "Again", hint: "1" },
  { value: 2, label: "Hard", hint: "2" },
  { value: 3, label: "Good", hint: "3" },
  { value: 4, label: "Easy", hint: "4" },
] as const;

// Script first; the English comes on reveal, and the romanisation is a
// further tap (the plan: a hint, never the headline). Keys: Space reveals,
// 1-4 rate. Response time runs from the card appearing to the rating.
export function ReviewCard({ card }: { card: CardView }) {
  const [revealed, setRevealed] = useState(false);
  const [showRoman, setShowRoman] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(0);
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    shownAt.current = performance.now();
  }, [card.cardId]);

  const reveal = useCallback(() => {
    setRevealed(true);
    audio.current?.play().catch(() => {}); // autoplay can be refused; the button remains
  }, []);

  const submit = useCallback(
    (value: number) => {
      if (pending) return;
      setError(null);
      const ms = performance.now() - shownAt.current;
      start(async () => {
        try {
          await rate(card.cardId, value, ms);
        } catch {
          setError("That rating did not save. Try again.");
        }
      });
    },
    [card.cardId, pending],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("button, a, input, audio")) return;
      if (!revealed && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        reveal();
      } else if (revealed && ["1", "2", "3", "4"].includes(e.key)) {
        submit(Number(e.key));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [revealed, reveal, submit]);

  return (
    <div className="w-full max-w-md rounded-2xl border border-zinc-200 p-6 text-center dark:border-zinc-800">
      {card.isNew && <p className="mb-2 text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">New word</p>}
      <p lang="th" className="font-[family-name:var(--font-thai)] text-6xl leading-tight">
        {card.thai}
      </p>
      {card.audioFile && <audio ref={audio} preload="auto" src={`/audio/${card.audioFile}`} />}

      {!revealed ? (
        <button onClick={reveal} className="mt-8 w-full rounded-xl bg-zinc-900 py-3 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
          Show answer <span className="opacity-60">(space)</span>
        </button>
      ) : (
        <>
          <p className="mt-6 text-xl">{card.english}</p>
          {showRoman ? (
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">
              {card.paiboon} <span className="text-xs">({card.tones})</span>
            </p>
          ) : (
            <button onClick={() => setShowRoman(true)} className="mt-2 text-sm text-zinc-500 underline">
              Show romanisation
            </button>
          )}
          {card.audioFile && (
            <button onClick={() => audio.current?.play()} className="mt-3 block w-full text-sm text-zinc-500 underline">
              Play again
            </button>
          )}
          <div className="mt-8 grid grid-cols-4 gap-2">
            {RATINGS.map((r) => (
              <button
                key={r.value}
                disabled={pending}
                onClick={() => submit(r.value)}
                className="rounded-xl border border-zinc-300 py-3 text-sm font-medium disabled:opacity-50 dark:border-zinc-700"
              >
                {r.label}
                <span className="block text-xs opacity-50">{r.hint}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
    </div>
  );
}
