import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { words, type Syllable } from "@/db/schema";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Words · Learn Thai" };

const TONE_LABEL: Record<Syllable["tone"], string> = {
  mid: "mid",
  low: "low",
  falling: "falling",
  high: "high",
  rising: "rising",
};

// Read-only. Script first: the romanisation is a hint behind a tap, never
// the headline (owner's choice in the build plan, since they read script).
//
// Shape required by Cache Components (Next 16): the shell prerenders, and
// the part that reads the database sits inside <Suspense> and calls
// connection(), so it runs per request. Without the boundary the build
// refuses the route; without connection() the synchronous better-sqlite3
// query would run once at build time and freeze the list.
export default function WordsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <header className="mb-8 flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold">Your words</h1>
        <span className="flex gap-4 text-sm">
          <Link href="/" className="text-zinc-600 underline dark:text-zinc-400">Today</Link>
          <Link href="/learn" className="text-zinc-600 underline dark:text-zinc-400">Learn</Link>
        </span>
      </header>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading words…</p>}>
        <WordList />
      </Suspense>
    </main>
  );
}

async function WordList() {
  await connection();
  const rows = db().select().from(words).orderBy(asc(words.id)).all();

  const groups = new Map<string, typeof rows>();
  for (const w of rows) {
    const tag = w.tags[0] ?? "other";
    groups.set(tag, [...(groups.get(tag) ?? []), w]);
  }

  return (
    <>
      <p className="mb-8 text-sm text-zinc-600 dark:text-zinc-400">
        {rows.length} words. Tap a word for its romanisation and tones.
      </p>

      {rows.length === 0 && <p>No words yet.</p>}

      {[...groups].map(([tag, ws]) => (
        <section key={tag} className="mb-10">
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-zinc-500">{tag}</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {ws.map((w) => (
              <li key={w.id} className="rounded-lg border border-zinc-200 dark:border-zinc-800">
                <details className="group p-3">
                  <summary className="cursor-pointer list-none">
                    <span lang="th" className="block font-[family-name:var(--font-thai)] text-3xl leading-snug">
                      {w.thai}
                    </span>
                    <span className="block text-sm text-zinc-600 dark:text-zinc-400">{w.english}</span>
                  </summary>
                  <div className="mt-2 border-t border-zinc-100 pt-2 text-sm dark:border-zinc-800">
                    <p className="font-medium">{w.paiboon}</p>
                    <p className="text-xs text-zinc-500">
                      {w.syllables.map((s) => `${s.paiboon} ${TONE_LABEL[s.tone]}`).join(" · ")}
                    </p>
                    {w.audioFile && (
                      // preload="none": 100 words must not mean 100 downloads on open.
                      <audio controls preload="none" src={`/audio/${w.audioFile}`} className="mt-2 h-8 w-full" />
                    )}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
