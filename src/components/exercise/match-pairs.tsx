"use client";

import { useMemo, useState } from "react";
import { FeedbackBar } from "./feedback-bar";
import { playRight, playWrong } from "./sound";

export type Pair = { id: string; left: React.ReactNode; right: React.ReactNode; leftLang?: "th"; rightLang?: "th" };

/** Tap one on each side to pair them. Finished when every pair is matched; mistakes are counted. */
export function MatchPairs({ pairs, order, onDone, onContinue }: {
  pairs: Pair[];
  order: string[]; // the right column's order, chosen by the server so it is stable
  onDone: (mistakes: number, wrongKeys: string[]) => void; // wrongKeys: left items that were mismatched
  onContinue: () => void;
}) {
  const [left, setLeft] = useState<string | null>(null);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [wrong, setWrong] = useState<string | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [wrongKeys, setWrongKeys] = useState<Set<string>>(new Set());
  const byId = useMemo(() => Object.fromEntries(pairs.map((p) => [p.id, p])), [pairs]);
  const done = matched.size === pairs.length;

  const tapRight = (id: string) => {
    if (!left || matched.has(id)) return;
    if (id === left) {
      playRight();
      const next = new Set(matched).add(id);
      setMatched(next);
      setLeft(null);
      if (next.size === pairs.length) onDone(mistakes, [...wrongKeys]);
    } else {
      playWrong();
      setMistakes((m) => m + 1);
      setWrongKeys((w) => new Set(w).add(left));
      setWrong(id);
      setTimeout(() => setWrong(null), 400);
    }
  };

  const cell = (id: string, side: "l" | "r") =>
    // One fixed height for every cell, content centred: Thai in a tall face
    // and two-line English ("goad, javelin, spear") must not push one column
    // out of line with the other.
    `flex h-16 items-center justify-center rounded-2xl border-2 border-b-4 px-3 text-center font-medium leading-tight transition ${
      matched.has(id) ? "border-emerald-300 opacity-40 dark:border-emerald-800"
      : side === "l" && left === id ? "border-sky-500 bg-sky-50 dark:bg-sky-950"
      : side === "r" && wrong === id ? "border-rose-500 bg-rose-50 dark:bg-rose-950"
      : "border-zinc-300 dark:border-zinc-700"
    }`;

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-3">
          {pairs.map((p) => (
            <button key={p.id} disabled={matched.has(p.id)} onClick={() => setLeft(p.id)} lang={p.leftLang}
              className={`w-full ${cell(p.id, "l")} ${p.leftLang === "th" ? "font-[family-name:var(--font-thai)] text-2xl" : ""}`}>{p.left}</button>
          ))}
        </div>
        <div className="space-y-3">
          {order.map((id) => (
            <button key={id} disabled={matched.has(id)} onClick={() => tapRight(id)} lang={byId[id].rightLang}
              className={`w-full ${cell(id, "r")} ${byId[id].rightLang === "th" ? "font-[family-name:var(--font-thai)] text-2xl" : ""}`}>{byId[id].right}</button>
          ))}
        </div>
      </div>
      {done && <FeedbackBar correct={mistakes === 0} answer={`${mistakes} mismatch${mistakes === 1 ? "" : "es"} on the way`} onContinue={onContinue} />}
    </>
  );
}
