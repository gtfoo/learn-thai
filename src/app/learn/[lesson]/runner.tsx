"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { MatchPairs } from "@/components/exercise/match-pairs";
import { ProgressBar } from "@/components/exercise/progress";
import { QuestionCard } from "@/components/exercise/question-card";
import { ConceptCard } from "@/components/exercise/concept-card";
import { Tiles } from "@/components/exercise/tiles";
import { IntroCard } from "@/components/exercise/intro-card";
import { TypeCard } from "@/components/exercise/type-card";
import { PairCard } from "@/components/exercise/pair-card";
import { playDone } from "@/components/exercise/sound";
import type { Answer, Question } from "@/lib/lessons";
import type { SubmitResult } from "@/lib/path";
import { submitLessonAction } from "../actions";
import { answerLetter, answerWord } from "@/app/review/actions";
import type { WarmupCard } from "@/lib/warmup";

export function LessonRunner({ lessonId, attempt, title, isCheck, questions, warm = [], dueAfter = 0 }: {
  lessonId: string; attempt: number; title: string; isCheck: boolean; questions: Question[];
  warm?: WarmupCard[]; // due review cards asked first; graded by the review's own actions, not the lesson
  dueAfter?: number;
}) {
  const router = useRouter();
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [result, setResult] = useState<(SubmitResult & { streak: number }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const record = (a: Answer) => setAnswers((xs) => [...xs.filter((x) => x.qid !== a.qid), a]);
  const total = warm.length + questions.length;
  const [shownAt, setShownAt] = useState(() => Date.now());
  const next = () => {
    if (i + 1 < total) { setShownAt(Date.now()); return setI(i + 1); }
    start(async () => {
      try {
        const r = await submitLessonAction(lessonId, attempt, answers);
        setResult(r);
        if (r.passed) playDone();
      } catch {
        setError("Your result did not save. Go back to the path and try again.");
      }
    });
  };

  if (result || error) {
    return (
      <div className="mt-10 w-full max-w-md text-center">
        {error ? <p className="text-rose-600">{error}</p> : (
          <>
            <h1 className="text-2xl font-bold">
              {result!.passed ? (isCheck ? "Tested out!" : "Lesson complete") : isCheck ? "Not this time" : "Nearly there"}
            </h1>
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">
              {result!.right} of {result!.total} right.
              {isCheck && !result!.passed && " The lessons in this unit will cover what's missing."}
              {!isCheck && !result!.passed && " Pass with 3 in 4 right; try it again."}
            </p>
            {result!.streak > 0 && <p className="mt-4 text-lg font-bold text-amber-600">{result!.streak}-day streak</p>}
            {dueAfter > 0 && (
              <Link href="/review" className="mt-6 block rounded-2xl border-2 border-b-4 border-emerald-300 p-4 dark:border-emerald-800">
                <p className="font-bold">{dueAfter} more card{dueAfter === 1 ? "" : "s"} due</p>
                <p className="text-sm text-zinc-500">Today&apos;s review takes a few minutes</p>
              </Link>
            )}
            {result!.missed.length > 0 && (
              <div className="mt-6 rounded-2xl border-2 border-amber-200 p-4 dark:border-amber-900">
                <p className="text-sm text-zinc-500">Coming back in your daily review</p>
                <p lang="th" className="mt-2 font-[family-name:var(--font-thai)] text-3xl">{result!.missed.filter((k) => !k.startsWith("v:")).join(" ")}</p>
                {result!.missed.some((k) => k.startsWith("v:")) && (
                  <p lang="th" className="mt-1 font-[family-name:var(--font-thai)] text-2xl">{result!.missed.filter((k) => k.startsWith("v:")).map((k) => k.split(":")[1]).join("  ")}</p>
                )}
              </div>
            )}
          </>
        )}
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/" className="rounded-2xl bg-emerald-600 px-6 py-3 font-bold text-white">Home</Link>
          <Link href="/learn" className="rounded-2xl border-2 border-b-4 border-zinc-300 px-6 py-3 font-bold dark:border-zinc-700">Path</Link>
          {result && !result.passed && (
            <button onClick={() => router.refresh()} className="rounded-2xl border-2 border-b-4 border-zinc-300 px-6 py-3 font-bold dark:border-zinc-700">Try again</button>
          )}
        </div>
      </div>
    );
  }

  if (i < warm.length) {
    const w = warm[i];
    return (
      <>
        <header className="mb-6 flex w-full max-w-md items-center gap-4">
          <Link href="/learn" aria-label="Leave lesson" className="text-2xl text-zinc-400">✕</Link>
          <ProgressBar value={i / total} />
        </header>
        <p className="mb-4 w-full max-w-md text-xs text-zinc-500">{title} · warm-up {i + 1} of {warm.length}</p>
        <QuestionCard
          key={w.q.id}
          q={w.q}
          onAnswer={(chosen) => {
            const ms = Date.now() - shownAt;
            start(async () => {
              await (w.kind === "word" ? answerWord(w.cardId, chosen, ms) : answerLetter(w.cardId, chosen, ms)).catch(() => {});
            });
          }}
          onContinue={next}
        />
      </>
    );
  }
  const q = questions[i - warm.length];
  return (
    <>
      <header className="mb-6 flex w-full max-w-md items-center gap-4">
        <Link href="/learn" aria-label="Leave lesson" className="text-2xl text-zinc-400">✕</Link>
        <ProgressBar value={i / total} />
      </header>
      <p className="mb-4 w-full max-w-md text-xs text-zinc-500">{title}</p>
      {q.kind === "intro" ? (
        <IntroCard key={q.id} q={q} onContinue={next} />
      ) : q.kind === "concept" ? (
        <ConceptCard key={q.id} q={q} onContinue={next} />
      ) : q.kind === "tiles" ? (
        <div className="w-full max-w-md">
          <p className="mb-2 text-sm font-bold uppercase tracking-wide text-zinc-500">{q.ask}</p>
          <div className="mb-6 flex items-center gap-3">
            {q.audio && <button onClick={() => new Audio(`/audio/${q.audio}`).play().catch(() => {})} aria-label="Hear it" className="rounded-2xl border-2 border-b-4 border-sky-300 px-4 py-2 text-xl text-sky-600 dark:border-sky-800">▶</button>}
            <p className="text-lg">&ldquo;{q.english}&rdquo;</p>
          </div>
          <Tiles key={q.id} tiles={q.tiles} answer={q.answer} lang="th" onAnswer={(built) => record({ qid: q.id, order: built })} onContinue={next} />
        </div>
      ) : q.kind === "pair" ? (
        <PairCard key={q.id} q={q} onContinue={next} />
      ) : q.kind === "type" ? (
        <TypeCard key={q.id} q={q} onAnswer={(typed) => record({ qid: q.id, chosen: typed })} onContinue={next} />
      ) : q.kind === "mc" ? (
        <QuestionCard key={q.id} q={q} onAnswer={(chosen) => record({ qid: q.id, chosen })} onContinue={next} />
      ) : (
        <div className="w-full max-w-md">
          <p className="mb-6 text-sm font-bold uppercase tracking-wide text-zinc-500">{q.ask}</p>
          <MatchPairs
            key={q.id}
            pairs={q.pairs.map((p) => ({ ...p, leftLang: "th" as const }))}
            order={q.order}
            onDone={(_, wrongKeys) => record({ qid: q.id, wrongKeys })}
            onContinue={next}
          />
        </div>
      )}
      {pending && <p className="mt-4 text-sm text-zinc-500">Saving…</p>}
    </>
  );
}
