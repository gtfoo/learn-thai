"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { Strictness } from "@/lib/pitch";
import { changeStrictness } from "./actions";

const HELP: Record<Strictness, string> = {
  relaxed: "Close is good enough. Start here.",
  normal: "Your tone must sound like the right one; most of a sentence must be right.",
  strict: "The right tone and close to the voice's curve; nearly every letter of a sentence.",
};

export function StrictnessControl({ value, suggest }: { value: Strictness; suggest: Strictness | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (v: Strictness) => start(async () => { await changeStrictness(v); router.refresh(); });
  return (
    <section className="w-full">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-zinc-500">How strict</p>
      <div role="radiogroup" aria-label="Strictness" className="grid grid-cols-3 gap-2">
        {(["relaxed", "normal", "strict"] as const).map((s) => (
          <button key={s} role="radio" aria-checked={value === s} disabled={pending} onClick={() => set(s)}
            className={`rounded-xl border-2 border-b-4 px-3 py-2 text-sm font-bold capitalize ${value === s ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : "border-zinc-300 dark:border-zinc-700"}`}>
            {s}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-zinc-500">{HELP[value]}</p>
      {suggest && (
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          17 of your last 20 passed. Ready for <button className="font-bold underline" onClick={() => set(suggest)}>{suggest}</button>?
        </p>
      )}
    </section>
  );
}
