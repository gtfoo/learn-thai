"use client";

import { useEffect, useRef } from "react";
import type { ConceptQ } from "@/lib/lessons";
import { Contour, type Tone } from "./tone-pick";

/**
 * Consonant class, explained before it is asked: what it is (a spelling
 * group, not a sound), why it matters (it decides the tone), and the two
 * short lists to learn. Not graded. Every Thai example is passed in from the
 * verified content; nothing here is typed by hand.
 */
export function ConceptCard({ q, onContinue }: { q: ConceptQ; onContinue: () => void }) {
  const player = useRef<HTMLAudioElement | null>(null);
  const play = (f: string) => {
    player.current?.pause();
    player.current = new Audio(`/audio/${f}`);
    player.current.play().catch(() => {});
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Enter") onContinue(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onContinue]);

  const cls = ["mid", "high", "low"] as const;
  return (
    <div className="w-full max-w-md space-y-5 text-left">
      <div>
        <p className="text-sm font-bold uppercase tracking-wide text-sky-600">New idea</p>
        <h2 className="mt-1 text-2xl font-bold">Consonant class</h2>
      </div>
      <p>
        Every consonant is <b>mid</b>, <b>high</b> or <b>low</b> class. The names don&apos;t describe how the letter
        sounds: class is a spelling group you learn for each letter.
      </p>
      <p>
        <b>Why it matters:</b> Thai spelling shows a syllable&apos;s tone through the first consonant&apos;s class, the
        tone mark, and how the syllable ends. The same mark gives a different tone on each class:
      </p>

      <table className="w-full table-fixed text-center text-sm">
        <thead>
          <tr className="text-xs text-zinc-500">
            <th className="w-20 text-left font-normal" />
            {cls.map((c) => <th key={c} className="font-bold">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {q.rows.map((r) => (
            <tr key={r.label} className="border-t border-zinc-200 dark:border-zinc-800">
              <td className="py-2 text-left text-xs text-zinc-500">{r.label}</td>
              {cls.map((c) => {
                const cell = r.cells[c];
                return (
                  <td key={c} className="py-2">
                    <button type="button" disabled={!cell.audio} onClick={() => cell.audio && play(cell.audio)}
                      aria-label={cell.audio ? `Hear ${cell.paiboon}` : undefined} className="mx-auto flex flex-col items-center">
                      <span lang="th" className="font-[family-name:var(--font-thai)] text-2xl">{cell.thai}</span>
                      <span className="text-xs text-zinc-500">{cell.paiboon}{cell.audio ? " ▶" : ""}</span>
                      <span className="mt-0.5 flex items-center gap-1 text-xs"><Contour tone={cell.tone as Tone} />{cell.tone}</span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
        A high-class letter with no mark is <b>rising</b>, not high. The names are labels, not tones.
      </p>

      <div className="space-y-1 text-sm">
        <p><b>Mid, {q.letters.mid.length} letters:</b> <span lang="th" className="font-[family-name:var(--font-thai)] text-lg">{q.letters.mid.join(" ")}</span></p>
        <p><b>High, {q.letters.high.length} letters:</b> <span lang="th" className="font-[family-name:var(--font-thai)] text-lg">{q.letters.high.join(" ")}</span></p>
        <p><b>Low:</b> the other {q.letters.low}. Learn the two short lists; anything else is low.</p>
      </div>

      <details className="rounded-xl border-2 border-zinc-200 p-3 text-sm dark:border-zinc-800">
        <summary className="cursor-pointer font-bold">Rhymes Thai children learn them by</summary>
        {q.rhymes.map((r) => (
          <div key={r.cls} className="mt-3">
            <p className="flex items-center gap-3 text-xs font-bold uppercase text-zinc-500">
              {r.cls} class
              {r.line && (
                <button type="button" onClick={() => play(r.line!)} className="rounded-lg border-2 border-sky-300 px-2 py-0.5 normal-case text-sky-600 dark:border-sky-800">▶ whole rhyme</button>
              )}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {r.words.map((w) => (
                <button key={w.thai} type="button" disabled={!w.audio} onClick={() => w.audio && play(w.audio)}
                  aria-label={w.audio ? `Hear ${w.paiboon}` : undefined} className="flex flex-col items-center">
                  <span lang="th" className="font-[family-name:var(--font-thai)] text-xl">{w.thai}</span>
                  <span className="text-xs text-zinc-500">{w.paiboon}{w.audio ? " ▶" : ""}</span>
                </button>
              ))}
            </p>
            <p className="mt-1 text-zinc-600 dark:text-zinc-400">&ldquo;{r.english}&rdquo; Each word starts with a {r.cls}-class letter.</p>
            {r.rest.length > 0 && (
              <p className="text-xs text-zinc-500">
                Not in the rhyme:{" "}
                {r.rest.map((x, k) => (
                  <span key={x.letter}>{k ? ", " : ""}<span lang="th" className="font-[family-name:var(--font-thai)] text-base">{x.letter}</span> {x.sound}-{x.obsolete ? " (no longer used)" : ""}</span>
                ))}
              </p>
            )}
          </div>
        ))}
      </details>

      <button autoFocus onClick={onContinue} className="w-full rounded-2xl bg-emerald-600 py-3 font-bold text-white">Got it</button>
    </div>
  );
}
