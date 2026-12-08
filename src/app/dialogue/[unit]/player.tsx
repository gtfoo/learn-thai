"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { MultipleChoice } from "@/components/exercise/multiple-choice";
import { ProgressBar } from "@/components/exercise/progress";
import { playDone } from "@/components/exercise/sound";
import type { DialogueView } from "@/lib/dialogues";
import { answerDialogue } from "../actions";

/**
 * Listen first: each line plays as it appears, in its speaker's voice, Thai
 * script only; tap a line to see its romanisation and meaning. Then a few
 * questions about what happened, graded on the server.
 */
export function DialoguePlayer({ d }: { d: DialogueView }) {
  const [shown, setShown] = useState(1);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [stage, setStage] = useState<"listen" | "questions" | "done">("listen");
  const [qi, setQi] = useState(0);
  const [chosen, setChosen] = useState<string[]>([]);
  const [result, setResult] = useState<{ right: number; total: number; results: { q: string; answer: string; correct: boolean }[] } | null>(null);
  const [, start] = useTransition();
  const player = useRef<HTMLAudioElement | null>(null);
  const play = (f: string | null) => {
    if (!f) return;
    player.current?.pause();
    player.current = new Audio(`/audio/${f}`);
    player.current.play().catch(() => {});
  };
  useEffect(() => { if (stage === "listen") play(d.lines[shown - 1]?.audio ?? null); }, [shown, stage, d.lines]);

  const total = d.lines.length + d.questions.length;
  const progress = stage === "listen" ? (shown - 1) / total : stage === "questions" ? (d.lines.length + qi) / total : 1;

  if (stage === "done" && result) {
    return (
      <div className="mt-10 w-full max-w-md text-center">
        <h1 className="text-2xl font-bold">{d.title}</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">{result.right} of {result.total} right.</p>
        <ul className="mt-6 space-y-2 text-left text-sm">
          {result.results.map((r) => <li key={r.q}>{r.correct ? "✓" : "✗"} {r.q} <span className="text-zinc-500">{r.answer}</span></li>)}
        </ul>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/learn" className="rounded-2xl bg-emerald-600 px-6 py-3 font-bold text-white">Path</Link>
          <Link href={`/dialogue/${d.unit}`} className="rounded-2xl border-2 border-b-4 border-zinc-300 px-6 py-3 font-bold dark:border-zinc-700">Again</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md">
      <header className="mb-6 flex items-center gap-4">
        <Link href="/learn" aria-label="Leave" className="text-2xl text-zinc-400">✕</Link>
        <ProgressBar value={progress} />
      </header>
      <p className="mb-1 text-xs font-bold uppercase tracking-wide text-sky-600">Dialogue</p>
      <h1 className="mb-4 text-xl font-bold">{d.title}</h1>

      {stage === "listen" ? (
        <>
          <ol className="space-y-3">
            {d.lines.slice(0, shown).map((l, k) => {
              const left = d.lines[0].speaker === l.speaker;
              return (
                <li key={k} className={`flex ${left ? "justify-start" : "justify-end"}`}>
                  <button type="button" onClick={() => { play(l.audio); setOpen((o) => new Set(o).add(k)); }}
                    className={`max-w-[85%] rounded-2xl border-2 px-4 py-2 text-left ${left ? "border-zinc-300 dark:border-zinc-700" : "border-sky-300 dark:border-sky-800"}`}>
                    <span className="block text-xs text-zinc-500">{l.name} ▶</span>
                    <span lang="th" className="font-[family-name:var(--font-thai)] text-2xl">{l.thai}</span>
                    {open.has(k) ? (
                      <span className="mt-1 block text-sm text-zinc-600 dark:text-zinc-400">{l.paiboon}<br />&ldquo;{l.english}&rdquo;</span>
                    ) : (
                      <span className="mt-1 block text-xs text-zinc-400">tap for meaning</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
          <button autoFocus onClick={() => (shown < d.lines.length ? setShown(shown + 1) : setStage("questions"))}
            className="mt-8 w-full rounded-2xl bg-emerald-600 py-3 font-bold text-white">
            {shown < d.lines.length ? "Next line" : "Questions"}
          </button>
        </>
      ) : (
        <div>
          <p className="mb-4 text-lg font-bold">{d.questions[qi].q}</p>
          <MultipleChoice
            key={qi}
            options={d.questions[qi].options.map((o) => ({ id: o, label: o }))}
            correctId={d.questions[qi].answer}
            onAnswer={(id) => setChosen((c) => { const n = [...c]; n[qi] = id; return n; })}
            onContinue={() => {
              if (qi + 1 < d.questions.length) return setQi(qi + 1);
              start(async () => {
                const r = await answerDialogue(d.unit, chosen);
                setResult(r);
                setStage("done");
                playDone();
              });
            }}
          />
        </div>
      )}
    </div>
  );
}
