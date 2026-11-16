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
  audioFile: string | null;
  exercise: SentenceExercise;
};

/**
 * A sentence from the cast. Translate: the Thai, pick its meaning. Tiles: the
 * meaning, build the Thai. Listen: hear the speaker, pick the meaning, with
 * the Thai hidden until answered. Each plays the speaker's recording once
 * answered. Feedback is instant and local; the server works out which
 * exercise this card was given and grades it itself.
 */
export function SentenceCard({ s }: { s: SentenceView }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [roman, setRoman] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(0);
  const voice = useRef<HTMLAudioElement>(null);
  const [answered, setAnswered] = useState(false);
  const listen = s.exercise.type === "listen";
  useEffect(() => {
    shownAt.current = performance.now();
    if (listen) voice.current?.play().catch(() => {});
  }, [s.cardId, listen]);
  const playVoice = () => voice.current?.play().catch(() => {});

  const save = (answer: string | string[]) => {
    setAnswered(true);
    playVoice(); // the speaker says it once answered, in every exercise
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
        {listen ? "What did they say?" : s.exercise.type === "translate" ? "What does this mean?" : "Say it in Thai"}
      </p>
      <div className="my-5">{speaker}</div>
      {s.audioFile && <audio ref={voice} preload="auto" src={`/audio/${s.audioFile}`} />}
      {listen ? (
        <>
          <div className="mb-5 flex justify-center">
            <button onClick={playVoice} aria-label="Play the sentence"
              className="rounded-3xl border-2 border-b-4 border-sky-300 px-10 py-6 text-4xl text-sky-600 active:translate-y-0.5">▶</button>
          </div>
          {answered && (
            <p className="mb-4 text-center">
              <span lang="th" className="font-[family-name:var(--font-thai)] text-2xl">{s.thai}</span>
              <span className="block text-sm text-zinc-500">{s.paiboon}</span>
            </p>
          )}
          {glosses}
          <MultipleChoice
            options={("options" in s.exercise ? s.exercise.options : []).map((o) => ({ id: o, label: o }))}
            correctId={s.english}
            onAnswer={(id) => save(id)}
            onContinue={() => router.refresh()}
          />
        </>
      ) : s.exercise.type === "translate" ? (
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
            tiles={(s.exercise as Extract<SentenceExercise, { type: "tiles" }>).tiles}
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
