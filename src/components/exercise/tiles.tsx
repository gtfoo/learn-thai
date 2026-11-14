"use client";

import { useState } from "react";
import { FeedbackBar } from "./feedback-bar";
import { playRight, playWrong } from "./sound";

export type Tile = { id: string; text: string };

/** Build the answer by tapping tiles in order; tap a placed tile to take it back. */
export function Tiles({ tiles, answer, lang, onAnswer, onContinue }: {
  tiles: Tile[]; // shuffled by the server
  answer: string[]; // tile texts in order
  lang?: "th";
  onAnswer: (built: string[], ok: boolean) => void;
  onContinue: () => void;
}) {
  const [placed, setPlaced] = useState<string[]>([]);
  const [checked, setChecked] = useState<boolean | null>(null);
  const text = (id: string) => tiles.find((t) => t.id === id)!.text;
  const thai = lang === "th" ? "font-[family-name:var(--font-thai)] text-2xl" : "";

  const check = () => {
    const built = placed.map(text);
    const ok = built.join("\u0000") === answer.join("\u0000");
    (ok ? playRight : playWrong)();
    setChecked(ok);
    onAnswer(built, ok);
  };

  return (
    <>
      <div className="min-h-16 rounded-2xl border-b-2 border-zinc-300 p-2 dark:border-zinc-700">
        <div className="flex flex-wrap gap-2">
          {placed.map((id) => (
            <button key={id} disabled={checked !== null} onClick={() => setPlaced(placed.filter((p) => p !== id))} lang={lang}
              className={`rounded-xl border-2 border-b-4 border-zinc-300 px-3 py-2 dark:border-zinc-700 ${thai}`}>{text(id)}</button>
          ))}
        </div>
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {tiles.map((t) => (
          <button key={t.id} disabled={placed.includes(t.id) || checked !== null} onClick={() => setPlaced([...placed, t.id])} lang={lang}
            className={`rounded-xl border-2 border-b-4 px-3 py-2 transition ${placed.includes(t.id) ? "border-zinc-200 text-transparent dark:border-zinc-800" : "border-zinc-300 dark:border-zinc-700"} ${thai}`}>
            {t.text}
          </button>
        ))}
      </div>
      {checked === null ? (
        <button disabled={placed.length === 0} onClick={check}
          className="mt-8 w-full rounded-2xl bg-emerald-600 py-3 font-bold text-white disabled:bg-zinc-300 dark:disabled:bg-zinc-800">Check</button>
      ) : (
        <FeedbackBar correct={checked} answer={<span lang={lang} className={thai}>{answer.join(lang === "th" ? "" : " ")}</span>} onContinue={onContinue} />
      )}
    </>
  );
}
