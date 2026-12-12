"use client";

import { useEffect, useRef } from "react";
import type { ClassConceptQ, ConceptCell, ConceptQ, EndingsConceptQ, Heard, ToneConceptQ, VowelConceptQ, ParticlesConceptQ } from "@/lib/lessons";
import { Contour, type Tone } from "./tone-pick";

/**
 * Consonant class, explained before it is asked: what it is (a spelling
 * group, not a sound), why it matters (it decides the tone), and the two
 * short lists to learn. Not graded. Every Thai example is passed in from the
 * verified content; nothing here is typed by hand.
 */
export function ConceptCard({ q, onContinue }: { q: ConceptQ; onContinue: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Enter") onContinue(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onContinue]);
  if (q.topic === "vowels") return <VowelCard q={q} onContinue={onContinue} />;
  if (q.topic === "endings") return <EndingsCard q={q} onContinue={onContinue} />;
  if (q.topic === "class") return <ClassCard q={q} onContinue={onContinue} />;
  if (q.topic === "particles") return <ParticlesCard q={q} onContinue={onContinue} />;
  return <ToneCard q={q} onContinue={onContinue} />;
}

function usePlay() {
  const player = useRef<HTMLAudioElement | null>(null);
  return (f: string) => {
    player.current?.pause();
    player.current = new Audio(`/audio/${f}`);
    player.current.play().catch(() => {});
  };
}

/** A Thai word you can tap to hear, with its romanisation under it. */
function Word({ w, play }: { w: Heard; play: (f: string) => void }) {
  return (
    <button type="button" disabled={!w.audio} onClick={() => w.audio && play(w.audio)} aria-label={w.audio ? `Hear ${w.paiboon}` : undefined}
      className="inline-flex flex-col items-center">
      <span lang="th" className="font-[family-name:var(--font-thai)] text-xl">{w.thai}</span>
      <span className="text-xs text-zinc-500">{w.paiboon}{w.audio ? " ▶" : ""}</span>
    </button>
  );
}

/**
 * Vowels, explained before they are asked (owner, 2026-11-20: "no
 * instructions, no sound, it's simply a guessing game"): where a vowel sits
 * round its consonant, short against long, and how to say the romanisation's
 * special letters. Every Thai word comes from the verified vowel table.
 */
function VowelCard({ q, onContinue }: { q: VowelConceptQ; onContinue: () => void }) {
  const play = usePlay();
  return (
    <div className="w-full max-w-md space-y-5 text-left">
      <div>
        <p className="text-sm font-bold uppercase tracking-wide text-sky-600">New idea</p>
        <h2 className="mt-1 text-2xl font-bold">Thai vowels</h2>
      </div>
      <p>
        A vowel is written <b>around</b> its consonant. The dotted circle <span lang="th" className="font-[family-name:var(--font-thai)] text-xl">◌</span> shows
        where the consonant goes. Tap a word to hear it.
      </p>
      <ul className="space-y-2">
        {q.places.map((p) => (
          <li key={p.where} className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-3">
            <span lang="th" className="font-[family-name:var(--font-thai)] text-3xl">{p.form}</span>
            <span className="text-sm">{p.where} · <b>{p.sound}</b></span>
            <Word w={p.example} play={play} />
          </li>
        ))}
      </ul>
      <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
        <p><b>Short or long:</b> every vowel is one or the other, and the difference can change the word. In the romanisation a long vowel is written double.</p>
        <div className="mt-2 flex items-center justify-around">
          {[q.length.short, q.length.long].map((x) => (
            <div key={x.form} className="flex flex-col items-center">
              <span lang="th" className="font-[family-name:var(--font-thai)] text-3xl">{x.form}</span>
              <span className="text-xs font-bold">{x.sound} · {x === q.length.short ? "short" : "long"}</span>
              <Word w={x.example} play={play} />
            </div>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm"><b>Letters English doesn&apos;t use</b> (roughly; listen to the word):</p>
        <ul className="space-y-2 text-sm">
          {q.letters.map((l) => (
            <li key={l.letter} className="grid grid-cols-[2rem_1fr_auto] items-center gap-3">
              <span className="text-2xl font-bold">{l.letter}</span>
              <span>{l.like}</span>
              <Word w={l.example} play={play} />
            </li>
          ))}
        </ul>
      </div>
      <button autoFocus onClick={onContinue} className="w-full rounded-2xl bg-emerald-600 py-3 font-bold text-white">Got it</button>
    </div>
  );
}

/**
 * Ending sounds (owner, 2026-11-20: "why is this ending with -t? i dont see
 * any t"). A syllable can end in only 8 sounds, so letters fold into the
 * ending made at the same place in the mouth. Groups from the letter table.
 */
function EndingsCard({ q, onContinue }: { q: EndingsConceptQ; onContinue: () => void }) {
  const play = usePlay();
  const big = [...q.groups].sort((a, b) => b.letters.length - a.letters.length)[0];
  return (
    <div className="w-full max-w-md space-y-5 text-left">
      <div>
        <p className="text-sm font-bold uppercase tracking-wide text-sky-600">New idea</p>
        <h2 className="mt-1 text-2xl font-bold">Ending sounds</h2>
      </div>
      <p>
        A Thai syllable can end in only <b>{q.groups.length} sounds</b>. A letter at the end of a syllable folds into the
        one made at the same place in the mouth, cut short instead of released.
      </p>
      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
        So <b>{big.starts.map((x) => `${x}-`).join(", ")}</b> all end as <b>-{big.sound}</b>: {big.letters.length} letters
        that look nothing like a t.
      </p>
      <ul className="space-y-3">
        {q.groups.map((g) => (
          <li key={g.sound} className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-3">
            <span className="text-xl font-bold">-{g.sound}</span>
            <span>
              <span lang="th" className="font-[family-name:var(--font-thai)] text-xl">{g.letters.join(" ")}</span>
              {g.starts.length > 1 || g.starts[0] !== g.sound ? (
                <span className="block text-xs text-zinc-500">start as {g.starts.map((x) => `${x}-`).join(", ")}</span>
              ) : null}
            </span>
            {g.example ? <Word w={g.example} play={play} /> : <span />}
          </li>
        ))}
      </ul>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Never at the end: <span lang="th" className="font-[family-name:var(--font-thai)] text-lg">{q.never.join(" ")}</span>
      </p>
      <button autoFocus onClick={onContinue} className="w-full rounded-2xl bg-emerald-600 py-3 font-bold text-white">Got it</button>
    </div>
  );
}

const CLS = ["mid", "high", "low"] as const;

/** A chart cell: the tone with its shape, and a word to hear it in. */
function Cell({ c, play }: { c: ConceptCell | null; play: (f: string) => void }) {
  if (!c) return <span className="text-xs text-zinc-400">not used</span>;
  return (
    <button type="button" disabled={!c.audio} onClick={() => c.audio && play(c.audio)} aria-label={`Hear ${c.paiboon}`} className="mx-auto flex flex-col items-center">
      <span lang="th" className="font-[family-name:var(--font-thai)] text-xl">{c.thai}</span>
      <span className="text-xs text-zinc-500">{c.paiboon}{c.audio ? " ▶" : ""}</span>
      <span className="mt-0.5 flex items-center gap-1 text-xs"><Contour tone={c.tone as Tone} />{c.tone}</span>
    </button>
  );
}

function ChartTable({ rows, play }: { rows: { label: string; cells: Record<"mid" | "high" | "low", ConceptCell | null> }[]; play: (f: string) => void }) {
  return (
    <table className="w-full table-fixed text-center text-sm">
      <thead><tr className="text-xs text-zinc-500"><th className="w-24 text-left font-normal" />{CLS.map((c) => <th key={c} className="font-bold">{c}</th>)}</tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className="border-t border-zinc-200 dark:border-zinc-800">
            <td lang="th" className="py-2 text-left text-xs text-zinc-500">{r.label}</td>
            {CLS.map((c) => <td key={c} className="py-2"><Cell c={r.cells[c]} play={play} /></td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const TONE_SHAPE: Record<string, string> = {
  mid: "level, in the middle of your voice",
  low: "low, and falling a little",
  falling: "starts high, then drops",
  high: "high, rising a little at the end",
  rising: "dips low, then climbs",
};

/**
 * The tone units' cards. Units 7-10 asked about marks, live and dead
 * syllables, rules and tones with nothing to say what they are (owner,
 * 2026-11-22). Every Thai word is from the verified tone chart; the English
 * descriptions of the tones are a guide, and the recordings are what to trust.
 */
function ToneCard({ q, onContinue }: { q: ToneConceptQ; onContinue: () => void }) {
  const play = usePlay();
  const head = { marks: "Tone marks", livedead: "Live and dead syllables", rules: "Working out the tone", tones: "The five tones", read: "Reading new words" }[q.topic];
  return (
    <div className="w-full max-w-md space-y-5 text-left">
      <div>
        <p className="text-sm font-bold uppercase tracking-wide text-sky-600">New idea</p>
        <h2 className="mt-1 text-2xl font-bold">{head}</h2>
      </div>

      {q.topic === "marks" && (
        <>
          <p>
            Thai has <b>four tone marks</b>, written above the consonant (above any vowel there too). Their names count up:
            <span lang="th" className="font-[family-name:var(--font-thai)]"> เอก</span> 1st,
            <span lang="th" className="font-[family-name:var(--font-thai)]"> โท</span> 2nd,
            <span lang="th" className="font-[family-name:var(--font-thai)]"> ตรี</span> 3rd,
            <span lang="th" className="font-[family-name:var(--font-thai)]"> จัตวา</span> 4th.
          </p>
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            A mark does <b>not</b> name the tone by itself: the same mark gives a different tone on each consonant class.
            In the questions, <span lang="th" className="font-[family-name:var(--font-thai)] text-lg">อ</span> only carries the mark; look at the small sign above it.
          </p>
          <ul className="space-y-2">
            {q.marks.map((m) => (
              <li key={m.mark} className="grid grid-cols-[2.5rem_1fr] items-center gap-3">
                <span lang="th" className="font-[family-name:var(--font-thai)] text-3xl">{"\u25cc" + m.mark}</span>
                <span><span lang="th" className="font-[family-name:var(--font-thai)] text-lg">{m.name}</span> · {m.ordinal} mark{!m.cells.high && !m.cells.low ? " · mid-class letters only" : ""}</span>
              </li>
            ))}
          </ul>
          <ChartTable rows={q.marks.map((m) => ({ label: `\u25cc${m.mark} ${m.name}`, cells: m.cells }))} play={play} />
        </>
      )}

      {q.topic === "livedead" && (
        <>
          <p>Every syllable is <b>live</b> or <b>dead</b>. Without a tone mark, that decides its tone.</p>
          {([["Live", "ends in a long vowel, or in -n, -m, -ng, -y or -w: sounds you can hold", q.live.examples], ["Dead", "ends in a short vowel, or in -k, -t or -p: sounds that stop", q.dead.examples]] as const).map(([name, rule, ex]) => (
            <div key={name}>
              <p className="text-sm"><b>{name}</b>: {rule}.</p>
              <ul className="mt-2 space-y-1">
                {ex.map((e) => (
                  <li key={e.thai} className="grid grid-cols-[auto_1fr] items-center gap-3 text-sm">
                    <Word w={e} play={play} />
                    <span className="text-zinc-600 dark:text-zinc-400">{e.why}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}

      {q.topic === "rules" && (
        <>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Find the <b>class</b> of the first consonant.</li>
            <li>A <b>tone mark</b>? Read the tone from the mark and the class.</li>
            <li>No mark? Is the syllable <b>live or dead</b>? A dead low-class syllable also depends on the vowel&apos;s length.</li>
          </ol>
          <ChartTable rows={q.chart} play={play} />
        </>
      )}

      {q.topic === "read" && (
        <>
          <p>Every word here is new to you. Work out how it sounds <b>before</b> you hear it; the recording plays once you answer.</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Find the <b>vowel</b>: where it sits round the consonant, and whether it is short or long.</li>
            <li>Find the first consonant&apos;s <b>class</b>.</li>
            <li>A <b>tone mark</b>? Mark and class give the tone. No mark? <b>Live or dead</b> does.</li>
          </ol>
          <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            <p>In the romanisation the tone is the mark over the vowel, and a long vowel is written double:</p>
            <ul className="mt-2 grid grid-cols-5 gap-1 text-center">
              {[["a", "mid"], ["à", "low"], ["â", "falling"], ["á", "high"], ["ǎ", "rising"]].map(([m, t]) => (
                <li key={t}><span className="block text-xl font-bold">{m}</span><span className="flex items-center justify-center gap-1 text-xs"><Contour tone={t as Tone} />{t}</span></li>
              ))}
            </ul>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">The wrong choices change one thing: a tone, or a vowel&apos;s length.</p>
        </>
      )}

      {q.topic === "tones" && (
        <>
          <p>Thai has <b>five tones</b>. The same syllable on a different tone is a different word. Tap each to hear it.</p>
          <ul className="space-y-3">
            {q.tones.map((t) => (
              <li key={t.tone} className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-3">
                <Contour tone={t.tone as Tone} />
                <span className="text-sm"><b>{t.tone}</b>: {TONE_SHAPE[t.tone]}</span>
                <Word w={t.example} play={play} />
              </li>
            ))}
          </ul>
        </>
      )}

      <button autoFocus onClick={onContinue} className="w-full rounded-2xl bg-emerald-600 py-3 font-bold text-white">Got it</button>
    </div>
  );
}

function ClassCard({ q, onContinue }: { q: ClassConceptQ; onContinue: () => void }) {
  const play = usePlay();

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

/**
 * Polite particles (owner, 2026-12-12; ค่ะ was the most-lapsed word). Every
 * Thai word here comes from the verified word list and the cast's verified
 * sentences; the rule is stated in English only.
 */
function ParticlesCard({ q, onContinue }: { q: ParticlesConceptQ; onContinue: () => void }) {
  const play = usePlay();
  return (
    <div className="w-full max-w-md space-y-5 text-left">
      <div>
        <p className="text-sm font-bold uppercase tracking-wide text-sky-600">New idea</p>
        <h2 className="mt-1 text-2xl font-bold">Polite endings</h2>
      </div>
      <p>
        Polite Thai ends a sentence with a small word that shows <b>who is speaking</b>. Men use one word for everything.
        Women use two: one for statements and one for questions. They are the same syllable, told apart only by the
        tone mark.
      </p>
      <ul className="space-y-3">
        {q.particles.map((p) => (
          <li key={p.thai} className="grid grid-cols-[4rem_1fr_auto] items-center gap-3">
            <span lang="th" className="font-[family-name:var(--font-thai)] text-3xl">{p.thai}</span>
            <span className="text-sm"><b>{p.paiboon}</b> · {p.tone} tone<span className="block text-zinc-500">{p.english}</span></span>
            {p.audio ? <button type="button" onClick={() => play(p.audio!)} aria-label={`Hear ${p.paiboon}`}
              className="rounded-xl border-2 border-b-4 border-sky-300 px-3 py-1 text-sky-600">▶</button> : <span />}
          </li>
        ))}
      </ul>
      <div>
        <p className="mb-2 text-sm font-bold">From the cast (tap to hear)</p>
        <ul className="space-y-2">
          {q.examples.map((e) => (
            <li key={e.thai}>
              <button type="button" disabled={!e.audio} onClick={() => e.audio && play(e.audio)} className="w-full rounded-xl border-2 border-zinc-200 p-3 text-left dark:border-zinc-800">
                <span lang="th" className="font-[family-name:var(--font-thai)] text-xl">{e.thai}</span>
                <span className="block text-sm text-zinc-500">{e.speaker} ({e.gender}): &ldquo;{e.english}&rdquo;</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <button autoFocus onClick={onContinue} className="w-full rounded-2xl bg-emerald-600 py-3 font-bold text-white">Got it</button>
    </div>
  );
}
