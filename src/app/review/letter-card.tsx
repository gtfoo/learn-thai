"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { QuestionCard } from "@/components/exercise/question-card";
import type { MCQ } from "@/lib/lessons";
import { answerLetter } from "./actions";

/** A letter you missed in a lesson, back for review. Graded on the server. */
export function LetterCard({ cardId, q }: { cardId: number; q: MCQ }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = performance.now();
  }, [cardId]);
  return (
    <>
      <p className="w-full max-w-md text-xs font-bold uppercase tracking-wide text-amber-600">Letter review</p>
      <QuestionCard
        q={q}
        onAnswer={(chosen) => {
          const ms = performance.now() - shownAt.current;
          start(async () => {
            try {
              await answerLetter(cardId, chosen, ms);
            } catch {
              setError("That answer did not save. It will come back.");
            }
          });
        }}
        onContinue={() => router.refresh()}
      />
      {error && <p className="text-sm text-rose-600">{error}</p>}
    </>
  );
}
