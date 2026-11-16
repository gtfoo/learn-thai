"use client";

import { useEffect, useRef, useState } from "react";
import { FeedbackBar } from "./feedback-bar";
import { playRight, playWrong } from "./sound";

export type Option = { id: string; label: React.ReactNode; lang?: "th"; audio?: string | null };

/**
 * Tap one. Feedback is instant (colours, sound, the right answer) and local;
 * whatever saves the result runs in onAnswer, and the learner moves on with
 * Continue. Keys 1-4 choose on a keyboard.
 *
 * An option with a recording gets its own ▶, beside it rather than inside it:
 * listening must never count as answering. Shift+1-4 plays it on a keyboard.
 */
export function MultipleChoice({
  options,
  correctId,
  onAnswer,
  onContinue,
  columns = 1,
  explain,
  extra,
}: {
  options: Option[];
  correctId: string;
  onAnswer: (id: string, correct: boolean) => void;
  onContinue: () => void;
  columns?: 1 | 2;
  explain?: string;
  extra?: React.ReactNode; // shown in the feedback bar, e.g. a replay button
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const play = (file: string) => {
    player.current?.pause();
    player.current = new Audio(`/audio/${file}`);
    player.current.play().catch(() => {});
  };

  const choose = (id: string) => {
    if (chosen) return;
    setChosen(id);
    const ok = id === correctId;
    (ok ? playRight : playWrong)();
    onAnswer(id, ok);
  };

  useEffect(() => {
    if (chosen) return;
    const onKey = (e: KeyboardEvent) => {
      // Shift+digit arrives as "!", "@", "#", "$" on most layouts; e.code is layout-proof.
      const i = /^Digit[1-9]$/.test(e.code) ? Number(e.code.slice(5)) - 1 : -1;
      if (i < 0 || i >= options.length) return;
      if (e.shiftKey) {
        const a = options[i].audio;
        if (a) play(a);
      } else {
        choose(options[i].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const style = (id: string) => {
    if (!chosen) return "border-zinc-300 hover:border-zinc-500 active:translate-y-0.5 dark:border-zinc-700";
    if (id === correctId) return "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200";
    if (id === chosen) return "border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200";
    return "border-zinc-200 opacity-50 dark:border-zinc-800";
  };

  return (
    <>
      <div className={`grid gap-3 ${columns === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
        {options.map((o, i) => (
          <div key={o.id} className="flex items-stretch gap-2">
            {o.audio && (
              <button
                type="button"
                onClick={() => play(o.audio!)}
                aria-label={`Hear option ${i + 1}`}
                className="shrink-0 rounded-2xl border-2 border-b-4 border-sky-300 px-4 text-lg text-sky-600 active:translate-y-0.5 dark:border-sky-800"
              >
                ▶
              </button>
            )}
            <button
              disabled={!!chosen}
              onClick={() => choose(o.id)}
              lang={o.lang}
              className={`flex flex-1 items-center gap-3 rounded-2xl border-2 border-b-4 px-4 py-3 text-left font-medium transition ${style(o.id)} ${
                o.lang === "th" ? "font-[family-name:var(--font-thai)] text-2xl" : ""
              }`}
            >
              <span className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs text-zinc-400 sm:flex">{i + 1}</span>
              {o.label}
            </button>
          </div>
        ))}
      </div>
      {chosen && (
        <FeedbackBar
          correct={chosen === correctId}
          answer={explain ?? options.find((o) => o.id === correctId)?.label}
          note={chosen === correctId ? explain : undefined}
          extra={extra}
          onContinue={onContinue}
        />
      )}
    </>
  );
}
