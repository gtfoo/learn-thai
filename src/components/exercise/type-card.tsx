"use client";

import { useEffect, useRef, useState } from "react";
import type { TypeQ } from "@/lib/lessons";
import { diffThai, looksLatin, swappedLetter, typedRight } from "@/lib/thai-typing";
import { FeedbackBar } from "./feedback-bar";
import { KeyboardMap } from "./keyboard-map";
import { playRight, playWrong } from "./sound";

const thai = "font-[family-name:var(--font-thai)]";
// Marks that sit above or below a letter: shown on a dotted circle when alone.
const COMBINING = /[ัิ-ฺ็-๎]/;
const alone = (ch: string) => (COMBINING.test(ch) ? `◌${ch}` : ch);

/** How to get the Thai keyboard, shown on demand and whenever Latin letters are typed. */
function KeyboardHelp() {
  return (
    <div className="mt-3 rounded-2xl border-2 border-zinc-200 p-4 text-sm text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
      <p className="font-bold">Add the Thai keyboard once</p>
      <p className="mt-2"><b>iPhone:</b> Settings → General → Keyboard → Keyboards → Add New Keyboard → Thai.</p>
      <p className="mt-1"><b>Android (Gboard):</b> Gboard settings → Languages → Add keyboard → Thai.</p>
      <p className="mt-2">Then switch with the 🌐 globe key (iPhone) or the globe or space bar (Android).</p>
      <p className="mt-2 text-zinc-500">
        Vowels written before a consonant (เ แ โ ใ ไ) are typed first, just as they look. A tone mark goes after
        the vowel above or below it, but either order is accepted here.
      </p>
    </div>
  );
}

/** Type the answer in Thai: instant feedback here, graded again on the server. */
export function TypeCard({ q, onAnswer, onContinue }: { q: TypeQ; onAnswer: (typed: string, correct: boolean) => void; onContinue: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [checked, setChecked] = useState<{ typed: string; ok: boolean } | null>(null);
  const [help, setHelp] = useState(false);
  const [roman, setRoman] = useState(Boolean(q.name));
  useEffect(() => {
    // Copying needs no sound first; typing from memory starts with it.
    if (!q.show) audio.current?.play().catch(() => {});
    input.current?.focus();
  }, [q.id, q.show]);

  const check = (typed: string) => {
    if (checked) return;
    const ok = typedRight(typed, q.answer);
    (ok ? playRight : playWrong)();
    setChecked({ typed, ok });
    onAnswer(typed, ok);
    if (q.show) audio.current?.play().catch(() => {});
  };

  const latin = looksLatin(value);
  const swap = checked && !checked.ok ? swappedLetter(checked.typed, q.answer) : null;
  const parts = checked && !checked.ok && checked.typed ? diffThai(checked.typed, q.answer) : [];
  const missing = parts.filter((p) => p.kind === "missing").flatMap((p) => [...p.text]);
  const extra = parts.filter((p) => p.kind === "extra").flatMap((p) => [...p.text]);
  // Keys to show after a miss (owner, 2026-12-12: misses looked like hunting for keys):
  // the swapped letter, else what was missing, else (nothing typed) the whole answer.
  const keys = !checked || checked.ok ? [] : swap ? [swap.expected] : missing.length ? missing : [...q.answer].slice(0, 8);

  return (
    <div className="w-full max-w-md pb-40">
      <p className="text-sm font-bold uppercase tracking-wide text-zinc-500">{q.ask}</p>
      <div className="my-6 flex min-h-24 flex-col items-center justify-center gap-3 text-center">
        {q.show && <p lang="th" className={`${thai} ${[...q.show].length <= 6 ? "text-6xl" : "text-3xl"}`}>{q.show}</p>}
        <div className="flex items-center gap-3">
          {q.audio && (
            <>
              <audio ref={audio} preload="auto" src={`/audio/${q.audio}`} />
              <button onClick={() => audio.current?.play()} aria-label="Play" className="rounded-2xl border-2 border-b-4 border-sky-300 px-5 py-3 text-2xl text-sky-600">▶</button>
            </>
          )}
          {q.english && <p className="text-lg">{q.name ? `the letter for “${q.english}”` : `“${q.english}”`}</p>}
        </div>
        {q.paiboon && (
          <p className="text-sm text-zinc-500">
            {roman ? <span className={q.name ? "text-xl font-medium text-zinc-800 dark:text-zinc-200" : ""}>{q.paiboon}</span>
              : <button onClick={() => setRoman(true)} className="underline">show romanisation</button>}
          </p>
        )}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); if (value.trim()) check(value); }}>
        <input
          ref={input}
          lang="th"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={checked !== null}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          aria-label="Type in Thai"
          placeholder="พิมพ์ที่นี่"
          className={`${thai} w-full rounded-2xl border-2 border-zinc-300 bg-white px-4 py-3 text-3xl dark:border-zinc-700 dark:bg-zinc-900`}
        />
        {latin && !checked && (
          <p className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-400">
            That&apos;s the English keyboard. Switch to Thai with the 🌐 key.
          </p>
        )}
        {!checked && (
          <div className="mt-4 flex items-center justify-between gap-3">
            <button type="button" onClick={() => check("")} className="text-sm text-zinc-500 underline">I don&apos;t know</button>
            <button type="submit" disabled={!value.trim()}
              className="rounded-2xl bg-emerald-600 px-6 py-3 font-bold text-white disabled:opacity-40">Check</button>
          </div>
        )}
      </form>
      {!checked && (
        <button onClick={() => setHelp(!help)} className="mt-4 text-sm text-sky-700 underline dark:text-sky-400">
          {help ? "Hide keyboard help" : "No Thai keyboard? How to add one"}
        </button>
      )}
      {(help || (latin && !checked)) && <KeyboardHelp />}
      {keys.length > 0 && <KeyboardMap targets={keys} />}

      {checked && (
        <FeedbackBar
          correct={checked.ok}
          answer={
            <span className="block">
              <span lang="th" className={`${thai} text-2xl`}>{q.answer}</span>
              {checked.typed && <span className="block">You typed <span lang="th" className={`${thai} text-xl`}>{checked.typed}</span></span>}
              {swap ? (
                <span className="block font-medium">
                  <span lang="th" className={thai}>{alone(swap.typed)}</span> should be <span lang="th" className={thai}>{alone(swap.expected)}</span>
                </span>
              ) : (
                <>
                  {missing.length > 0 && <span className="block">Missing: <span lang="th" className={thai}>{missing.map(alone).join(" ")}</span></span>}
                  {extra.length > 0 && <span className="block">Not in it: <span lang="th" className={thai}>{extra.map(alone).join(" ")}</span></span>}
                </>
              )}
            </span>
          }
          note={q.explain}
          onContinue={onContinue}
        />
      )}
    </div>
  );
}
