"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { MultipleChoice } from "@/components/exercise/multiple-choice";
import { Tiles } from "@/components/exercise/tiles";
import type { SentenceExercise } from "@/lib/sentences";
import { answerSentence } from "./actions";

export type SentenceView = {
  cardId: number;
  isNew: boolean;
  thai: string;
  english: string;
  paiboon: string;
  tokens: string[];
  speaker: { name: string; role: string };
  newWords: { thai: string; english: string; paiboon: string }[];
  exercise: SentenceExercise;
};

/**
 * A sentence from the cast. Translate: the Thai, pick its meaning. Tiles: the
 * meaning, build the Thai. Feedback is instant and local; the server works
 * out which exercise this card was given and grades it itself.
 */
export function SentenceCard({ s }: { s: SentenceView }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [roman, setRoman] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = performance.now();
  }, [s.cardId]);

  const save = (answer: string | string[]) => {
    const ms = performance.now() - shownAt.current;
    start(async () => {
      try {
        await answerSentence(s.cardId, s.exercise.type, answer, ms);
      } catch {
        setError("That answer did not save. It will come back.");
      }
    });
  };

  const speaker = (
    <p className="text-sm text-zinc-500">
      <span className="font-bold text-zinc-700 dark:text-zinc-300">{s.speaker.name}</span>, {s.speaker.role}
    </p>
  );
  const glosses = s.newWords.length > 0 && (
    <div className="mb-4 rounded-2xl border-2 border-sky-200 p-3 text-sm dark:border-sky-900">
      <p className="text-xs font-bold uppercase tracking-wide text-sky-700 dark:text-sky-400">New word{s.newWords.length > 1 ? "s" : ""}</p>
      {s.newWords.map((w) => (
        <p key={w.thai}><span lang="th" className="font-[family-name:var(--font-thai)] text-lg">{w.thai}</span> {w.paiboon} · {w.english}</p>
      ))}
    </div>
  );

  return (
    <div className="w-full max-w-md">
      <p className="text-sm font-bold uppercase tracking-wide text-zinc-500">
        {s.isNew ? <span className="text-sky-600">New sentence · </span> : null}
        {s.exercise.type === "translate" ? "What does this mean?" : "Say it in Thai"}
      </p>
      <div className="my-5">{speaker}</div>
      {s.exercise.type === "translate" ? (
        <>
          <p lang="th" className="font-[family-name:var(--font-thai)] text-4xl leading-snug">{s.thai}</p>
          <p className="mb-5 mt-2 text-sm text-zinc-500">
            {roman ? s.paiboon : <button onClick={() => setRoman(true)} className="underline">show romanisation</button>}
          </p>
          {glosses}
          <MultipleChoice
            options={s.exercise.options.map((o) => ({ id: o, label: o }))}
            correctId={s.english}
            onAnswer={(id) => save(id)}
            onContinue={() => router.refresh()}
          />
        </>
      ) : (
        <>
          <p className="mb-5 text-2xl font-medium">{s.english}</p>
          {glosses}
          <Tiles
            tiles={s.exercise.tiles}
            answer={s.tokens}
            lang="th"
            onAnswer={(built) => save(built)}
            onContinue={() => router.refresh()}
          />
        </>
      )}
      {error && <p className="mt-4 text-sm text-rose-600">{error}</p>}
    </div>
  );
}
