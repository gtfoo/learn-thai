"use client";

import { MultipleChoice } from "./multiple-choice";

export const TONES = ["mid", "low", "falling", "high", "rising"] as const;
export type Tone = (typeof TONES)[number];

// A small contour per tone, drawn here: the pitch shape is what to listen for.
const PATH: Record<Tone, string> = {
  mid: "M2 12 L30 12",
  low: "M2 14 L30 19",
  falling: "M2 8 Q16 2 30 20",
  high: "M2 9 Q20 9 30 3",
  rising: "M2 14 Q14 20 30 3",
};

export function Contour({ tone }: { tone: Tone }) {
  return (
    <svg width="32" height="22" viewBox="0 0 32 22" aria-hidden className="shrink-0">
      <path d={PATH[tone]} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function TonePick({ correct, onAnswer, onContinue }: { correct: Tone; onAnswer: (t: Tone, ok: boolean) => void; onContinue: () => void }) {
  return (
    <MultipleChoice
      options={TONES.map((t) => ({ id: t, label: <span className="flex items-center gap-2"><Contour tone={t} />{t}</span> }))}
      correctId={correct}
      onAnswer={(id, ok) => onAnswer(id as Tone, ok)}
      onContinue={onContinue}
    />
  );
}
