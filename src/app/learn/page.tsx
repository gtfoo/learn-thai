import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { dialogueList } from "@/lib/dialogues";
import { pathState } from "@/lib/path";

const DIALOGUES = dialogueList();

export const metadata: Metadata = { title: "Learn · Learn Thai" };

export default function LearnPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 pb-24 pt-6">
      <nav className="mb-6 flex items-center justify-between text-sm">
        <Link href="/" className="font-bold text-emerald-700 dark:text-emerald-400">← Home</Link>
        <Link href="/words" className="text-zinc-500 underline">Your words</Link>
      </nav>
      <h1 className="mb-1 text-2xl font-bold">Learn</h1>
      <p className="mb-8 text-sm text-zinc-500">Two paths, each unlocking in its own order. Every unit starts with a quick check: get 5 of 6 and you can skip it.</p>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading your path…</p>}>
        <Path />
      </Suspense>
    </main>
  );
}

async function Path() {
  await connection();
  const all = pathState();
  return (
    <div className="space-y-10">
      <Track title="Words" note="Topic units. Words from a passed lesson join your daily review first." units={all.filter((u) => u.track === "words")} />
      <Track title="Spelling" note="Type Thai on your phone's Thai keyboard: letters, then words, then sentences." units={all.filter((u) => u.track === "spelling")} />
      <Track title="Script refresher" note="Letters, vowels and tones. Letters you miss come back in your daily review." units={all.filter((u) => u.track === "script")} />
    </div>
  );
}

function Track({ title, note, units }: { title: string; note: string; units: ReturnType<typeof pathState> }) {
  return (
    <section>
      <h2 className="text-xl font-bold">{title}</h2>
      <p className="mb-4 text-sm text-zinc-500">{note}</p>
    <ol className="space-y-6">
      {units.map((u, ui) => (
        <li key={u.id} className={`rounded-3xl border-2 p-5 ${u.known ? "border-emerald-300 dark:border-emerald-800" : u.available ? "border-sky-300 dark:border-sky-800" : "border-zinc-200 opacity-60 dark:border-zinc-800"}`}>
          <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">Unit {ui + 1}</p>
          <h2 className="text-lg font-bold">{u.title}</h2>
          {u.comingIn ? (
            <p className="mt-2 text-sm text-zinc-500">Coming with {u.comingIn}.</p>
          ) : (
            <>
              {u.known && <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-400">{u.viaCheck ? "Tested out ✓ (lessons stay open for practice)" : "Done ✓"}</p>}
              {!u.available && <p className="mt-1 text-sm text-zinc-500">Finish the unit above to unlock.</p>}
              <div className="mt-4 flex flex-wrap gap-3">
                {u.lessons.map((l) => {
                  const label = l.kind === "check" ? "Test out" : `Lesson ${l.index}`;
                  const cls = `flex h-14 min-w-14 items-center justify-center rounded-full border-2 border-b-4 px-4 text-sm font-bold ${
                    l.passed ? "border-emerald-500 bg-emerald-500 text-white" : l.available ? "border-sky-400 text-sky-700 dark:text-sky-300" : "border-zinc-300 text-zinc-400 dark:border-zinc-700"
                  }`;
                  return l.available ? (
                    <Link key={l.id} href={`/learn/${l.id}`} className={cls}>{l.passed ? "✓ " : ""}{label}</Link>
                  ) : (
                    <span key={l.id} className={cls} aria-disabled>🔒 {label}</span>
                  );
                })}
              </div>
              {(() => {
                const dlg = DIALOGUES.find((x) => x.unit === u.id);
                if (!dlg) return null;
                return u.known ? (
                  <Link href={`/dialogue/${u.id}`} className="mt-4 flex items-center gap-2 rounded-2xl border-2 border-b-4 border-violet-300 px-4 py-3 text-sm font-bold dark:border-violet-800">
                    💬 Dialogue: {dlg.title}
                  </Link>
                ) : (
                  <p className="mt-4 text-sm text-zinc-500">💬 Finish the unit to unlock its dialogue, &ldquo;{dlg.title}&rdquo;.</p>
                );
              })()}
            </>
          )}
        </li>
      ))}
    </ol>
    </section>
  );
}
