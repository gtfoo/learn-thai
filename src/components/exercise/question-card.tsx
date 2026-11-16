"use client";

import { useEffect, useRef } from "react";
import type { MCQ } from "@/lib/lessons";
import { MultipleChoice } from "./multiple-choice";
import { Contour, type Tone } from "./tone-pick";

/** One multiple-choice question from the lesson engine: prompt, options, instant feedback. */
export function QuestionCard({ q, onAnswer, onContinue }: { q: MCQ; onAnswer: (chosen: string, correct: boolean) => void; onContinue: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const after = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    audio.current?.play().catch(() => {});
  }, [q.id]);
  const thaiOpts = q.options.some((o) => o.lang === "th");
  return (
    <div className="w-full max-w-md">
      <p className="text-sm font-bold uppercase tracking-wide text-zinc-500">{q.ask}</p>
      <div className="my-6 flex min-h-24 items-center justify-center gap-3">
        {q.prompt.text && (
          <p lang={q.prompt.lang} className={q.prompt.lang === "th" ? `font-[family-name:var(--font-thai)] ${q.prompt.big ? "text-7xl" : "text-4xl"}` : "text-2xl"}>
            {q.prompt.text}
          </p>
        )}
        {q.prompt.audio && (
          <>
            <audio ref={audio} preload="auto" src={`/audio/${q.prompt.audio}`} />
            <button onClick={() => audio.current?.play()} aria-label="Play" className="rounded-2xl border-2 border-b-4 border-sky-300 px-6 py-4 text-3xl text-sky-600">▶</button>
          </>
        )}
      </div>
      {q.prompt.hint && <p className="-mt-3 mb-5 text-center text-sm font-medium text-sky-700 dark:text-sky-300">{q.prompt.hint}</p>}
      {q.afterAudio && <audio ref={after} preload="auto" src={`/audio/${q.afterAudio}`} />}
      <MultipleChoice
        key={q.id}
        options={q.tones ? q.options.map((o) => ({ ...o, label: <span className="flex items-center gap-3"><Contour tone={o.id as Tone} />{o.label}</span> })) : q.options}
        correctId={q.answerId}
        columns={thaiOpts ? 2 : 1}
        onAnswer={(id, ok) => {
          // The letter's name only once answered: before, it could give the answer away.
          after.current?.play().catch(() => {});
          onAnswer(id, ok);
        }}
        extra={q.afterAudio ? (
          <button onClick={() => after.current?.play()} aria-label="Hear it again"
            className="rounded-xl border-2 border-b-4 border-sky-300 bg-white px-4 py-3 text-sky-600 dark:bg-zinc-900">▶</button>
        ) : undefined}
        onContinue={onContinue}
        explain={q.explain}
      />
    </div>
  );
}
