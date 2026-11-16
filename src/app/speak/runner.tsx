"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Contour } from "@/components/exercise/tone-pick";
import { FeedbackBar } from "@/components/exercise/feedback-bar";
import { ProgressBar } from "@/components/exercise/progress";
import { playDone, playRight, playWrong } from "@/components/exercise/sound";
import { track } from "@/lib/pitch";
import type { SayItem, ToneItem } from "@/lib/speaking";
import { answerSay, answerTone } from "./actions";
import { Curves } from "./curve";
import { canRecognise, canRecord, recognise, recordPcm } from "./mic";

type Result = { passed: boolean; line: React.ReactNode; you?: number[] };

function usePlayer() {
  const a = useRef<HTMLAudioElement | null>(null);
  return (file: string | null, then?: () => void) => {
    if (!file) return then?.();
    a.current?.pause();
    a.current = new Audio(`/audio/${file}`);
    a.current.onended = () => then?.();
    a.current.play().catch(() => then?.());
  };
}

export function SpeakRunner(props: { mode: "say"; items: SayItem[] } | { mode: "tone"; items: ToneItem[] }) {
  const { mode, items } = props;
  const [i, setI] = useState(0);
  const [right, setRight] = useState(0);
  const [heardFor, setHeardFor] = useState(-1);
  const [busy, setBusy] = useState<"" | "listening" | "scoring">("");
  const [level, setLevel] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [firstTry, setFirstTry] = useState(true);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const stopRef = useRef<() => void>(() => {});
  const play = usePlayer();
  const item = items[i];

  const supported = useSyncExternalStore(() => () => {}, () => (mode === "say" ? canRecognise() : canRecord()), () => true);
  const heardOnce = heardFor === i;
  // Beginner rule (owner, 2026-11-15): you hear it before you say it.
  useEffect(() => {
    if (!item) return;
    play(item.audio, () => setHeardFor(i));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  if (done) {
    return (
      <div className="mt-10 w-full max-w-md text-center">
        <h1 className="text-2xl font-bold">Speaking done</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">{right} of {items.length} on the first try.</p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/speak" className="rounded-2xl bg-emerald-600 px-6 py-3 font-bold text-white">Speak more</Link>
          <Link href="/" className="rounded-2xl border-2 border-b-4 border-zinc-300 px-6 py-3 font-bold dark:border-zinc-700">Home</Link>
        </div>
      </div>
    );
  }

  const next = () => {
    setResult(null);
    setFirstTry(true);
    setError("");
    if (i + 1 < items.length) setI(i + 1);
    else { setDone(true); playDone(); }
  };
  const settle = (r: Result) => {
    (r.passed ? playRight : playWrong)();
    if (r.passed && firstTry) setRight((n) => n + 1);
    setFirstTry(false);
    setResult(r);
  };

  const speak = async () => {
    setError("");
    setResult(null);
    setBusy("listening");
    try {
      if (mode === "say") {
        const it = item as SayItem;
        const rec = recognise();
        stopRef.current = rec.stop;
        const alts = await rec.done;
        setBusy("scoring");
        const r = await answerSay(it.itemType, it.thai, alts);
        settle({
          passed: r.passed,
          line: r.heard ? <>We heard <span lang="th" className="font-[family-name:var(--font-thai)] text-lg">{r.heard}</span> · {Math.round(r.similarity * 100)}% match</> : <>We didn&apos;t catch anything.</>,
        });
      } else {
        const it = item as ToneItem;
        const rec = recordPcm(3000, setLevel);
        stopRef.current = rec.stop;
        const { pcm, rate } = await rec.done;
        setBusy("scoring");
        const hz = track(pcm, rate).map((v) => Math.round(v * 10) / 10).slice(0, 600);
        const r = await answerTone(it.thai, hz);
        if (!r.heard) { setError("I couldn't hear a voice. Say the word a little louder, close to the mic."); return; }
        settle({
          passed: r.passed,
          you: r.points,
          line: <span className="flex items-center gap-2">Sounded like <Contour tone={r.closest} /> <b>{r.closest}</b>{r.closest !== it.tone && <> (it&apos;s {it.tone})</>}</span>,
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setError(/not-allowed|Permission|NotAllowed/i.test(msg) ? "The microphone is blocked. Allow it for this site in your browser's settings." : "Something went wrong listening. Try again.");
    } finally {
      setBusy("");
      setLevel(0);
    }
  };

  const tone = mode === "tone" ? (item as ToneItem) : null;
  return (
    <>
      <header className="mb-6 flex w-full max-w-md items-center gap-4">
        <Link href="/speak" aria-label="Leave speaking" className="text-2xl text-zinc-400">✕</Link>
        <ProgressBar value={i / items.length} />
      </header>
      <section className="w-full max-w-md">
        <p className="mb-4 text-xs font-bold uppercase tracking-wide text-sky-600">{mode === "say" ? "Say it" : "Say it with the right tone"}</p>
        <div className="flex items-center gap-4">
          <button onClick={() => play(item.audio, () => setHeardFor(i))} aria-label="Hear it" className="shrink-0 rounded-2xl border-2 border-b-4 border-sky-300 px-4 py-3 text-xl text-sky-600 active:translate-y-0.5 dark:border-sky-800">▶</button>
          <div>
            <p lang="th" className={`font-[family-name:var(--font-thai)] ${item.thai.length > 8 ? "text-3xl" : "text-5xl"}`}>{item.thai}</p>
            <p className="mt-1 text-sm text-zinc-500">{item.paiboon} · {item.english}</p>
          </div>
        </div>
        {tone && (
          <div className="mt-6">
            <p className="mb-2 flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400"><Contour tone={tone.tone} /> {tone.tone} tone</p>
            <Curves voice={tone.ref} you={result?.you} passed={result?.passed} />
          </div>
        )}
        {!supported ? (
          <p className="mt-8 rounded-xl bg-zinc-100 p-4 text-sm dark:bg-zinc-900">
            {mode === "say" ? "This browser can't turn speech into text (Chrome, Edge and Safari can). The tone drill still works here." : "This browser can't record audio."}
            <button onClick={next} className="ml-2 font-bold underline">Skip</button>
          </p>
        ) : (
          <div className="mt-10 flex flex-col items-center gap-3">
            <button
              onClick={busy === "listening" ? () => stopRef.current() : speak}
              disabled={!heardOnce || busy === "scoring" || Boolean(result)}
              aria-label={busy === "listening" ? "Stop" : "Speak"}
              className={`flex h-24 w-24 items-center justify-center rounded-full border-b-4 text-4xl text-white transition disabled:opacity-40 ${busy === "listening" ? "border-rose-700 bg-rose-500" : "border-sky-700 bg-sky-500"}`}
              style={busy === "listening" && mode === "tone" ? { transform: `scale(${1 + Math.min(0.25, level * 4)})` } : undefined}
            >
              {busy === "listening" ? "■" : "🎙"}
            </button>
            <p className="text-sm text-zinc-500">
              {!heardOnce ? "Listen first…" : busy === "listening" ? "Listening… say it now" : busy === "scoring" ? "Checking…" : result ? "" : "Tap and say it"}
            </p>
            {error && <p className="text-sm text-rose-600">{error}</p>}
          </div>
        )}
      </section>
      {result && (
        <FeedbackBar
          correct={result.passed}
          answer={result.line}
          note={result.line}
          extra={<button onClick={() => { setResult(null); void speak(); }} className="rounded-xl border-2 border-zinc-300 px-4 py-3 text-sm font-bold dark:border-zinc-700">Try again</button>}
          onContinue={next}
        />
      )}
    </>
  );
}
