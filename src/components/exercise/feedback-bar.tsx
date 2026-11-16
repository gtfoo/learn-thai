"use client";

import { useEffect } from "react";

/** The bar that slides up after an answer: right or wrong, the answer, Continue. */
export function FeedbackBar({ correct, answer, note, extra, onContinue }: { correct: boolean; answer?: React.ReactNode; note?: React.ReactNode; extra?: React.ReactNode; onContinue: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onContinue();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onContinue]);
  return (
    <div
      className={`fixed inset-x-0 bottom-0 border-t px-4 pb-6 pt-4 animate-[slide-up_150ms_ease-out] ${
        correct ? "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950" : "border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950"
      }`}
    >
      <div className="mx-auto flex max-w-md items-center justify-between gap-4">
        <div>
          <p className={`text-lg font-bold ${correct ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
            {correct ? "Correct" : "Not quite"}
          </p>
          {!correct && answer && <p className="text-sm text-zinc-700 dark:text-zinc-300">Answer: {answer}</p>}
          {correct && note && <p className="text-sm text-zinc-700 dark:text-zinc-300">{note}</p>}
        </div>
        {extra}
        <button
          autoFocus
          onClick={onContinue}
          className={`rounded-xl px-6 py-3 font-bold text-white ${correct ? "bg-emerald-600" : "bg-rose-600"}`}
        >
          Continue
        </button>
      </div>
    </div>
  );
}
