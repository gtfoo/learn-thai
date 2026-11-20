import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { sayItems, speakingStats, toneItems } from "@/lib/speaking";
import { SpeakRunner } from "./runner";
import { StrictnessControl } from "./strictness";

export const metadata: Metadata = { title: "Speak · Learn Thai" };

export default function SpeakPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  return (
    <main className="flex flex-1 flex-col items-center px-4 pb-32 pt-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Getting the words ready…</p>}>
        <Speak searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Speak({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  await connection();
  const { mode } = await searchParams;
  const now = new Date();
  // A fresh session per visit: Next 16 keeps a visited page's state (Activity).
  if (mode === "say") return <SpeakRunner key={crypto.randomUUID()} mode="say" items={sayItems(now)} />;
  if (mode === "tone") {
    const items = toneItems(now);
    if (items.length) return <SpeakRunner key={crypto.randomUUID()} mode="tone" items={items} />;
  }
  const s = speakingStats(now);
  return (
    <div className="w-full max-w-md space-y-8">
      <nav className="text-sm"><Link href="/" className="font-bold text-emerald-700 dark:text-emerald-400">← Home</Link></nav>
      <h1 className="text-2xl font-bold">Speak</h1>
      <div className="grid gap-3">
        <Link href="/speak?mode=say" className="rounded-2xl border-2 border-b-4 border-zinc-300 p-4 dark:border-zinc-700">
          <p className="font-bold">Say it</p>
          <p className="text-sm text-zinc-500">Hear a word or sentence, say it back, and see what the browser heard.</p>
        </Link>
        <Link href="/speak?mode=tone" className="rounded-2xl border-2 border-b-4 border-zinc-300 p-4 dark:border-zinc-700">
          <p className="font-bold">Tones</p>
          <p className="text-sm text-zinc-500">Say one word and see your pitch curve against the voice&apos;s.</p>
        </Link>
      </div>
      <StrictnessControl value={s.strictness} suggest={s.suggest} />
      <p className="text-xs text-zinc-500">
        Practice only: speaking never changes your review schedule. The tone drill sends only pitch numbers to this app. For Say it, the browser&apos;s own speech service does the listening (Chrome uses Google, Safari uses Apple).
      </p>
    </div>
  );
}
