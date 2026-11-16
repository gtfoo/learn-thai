import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { speakingStats } from "@/lib/speaking";
import { stats } from "@/lib/stats";
import { ReviewsChart } from "./reviews-chart";

export const metadata: Metadata = { title: "Stats · Learn Thai" };

export default function StatsPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-6">
      <nav className="mb-6 text-sm"><Link href="/" className="font-bold text-emerald-700 dark:text-emerald-400">← Home</Link></nav>
      <h1 className="mb-6 text-2xl font-bold">Your stats</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Counting…</p>}>
        <Stats />
      </Suspense>
    </main>
  );
}

function Tile({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="rounded-2xl border-2 border-zinc-200 p-3 dark:border-zinc-800">
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-xs text-zinc-500">{label}</p>
    </div>
  );
}

async function Stats() {
  await connection();
  const s = stats(new Date());
  const sp = speakingStats(new Date());
  const maxCat = Math.max(1, ...Object.values(s.byCategory));
  return (
    <div className="space-y-8">
      <section className="grid grid-cols-3 gap-3">
        <Tile value={s.words.known} label="words known" />
        <Tile value={s.words.learning} label="learning" />
        <Tile value={s.words.new} label="not started" />
        <Tile value={s.accuracy === null ? "–" : `${s.accuracy}%`} label="right, 14 days" />
        <Tile value={s.reviews} label="reviews, 14 days" />
        <Tile value={`${s.unitsDone}/${s.units}`} label="units done" />
      </section>

      <section>
        <h2 className="mb-3 font-bold">Reviews per day</h2>
        <ReviewsChart data={s.perDay} />
      </section>

      <section>
        <h2 className="mb-1 font-bold">Mistakes by kind, last 30 days</h2>
        <p className="mb-3 text-xs text-zinc-500">Weak-spot practice draws from these, most frequent first.</p>
        <ul className="space-y-2">
          {Object.entries(s.byCategory).map(([cat, n]) => (
            <li key={cat} className="grid grid-cols-[6rem_1fr_2rem] items-center gap-2 text-sm">
              <span>{cat}</span>
              <span className="h-3 rounded-r-[4px] bg-[#059669]" style={{ width: `${(n / maxCat) * 100}%`, minWidth: n ? 4 : 0 }} />
              <span className="text-right text-zinc-500">{n}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 font-bold">Tones you mix up</h2>
        {s.confusions.length ? (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-zinc-500"><th>The tone was</th><th>You chose</th><th className="text-right">Times</th></tr></thead>
            <tbody>{s.confusions.map((c) => <tr key={c.expected + c.given}><td>{c.expected}</td><td>{c.given}</td><td className="text-right">{c.n}</td></tr>)}</tbody>
          </table>
        ) : <p className="text-sm text-zinc-500">No tone mistakes yet: the tone units (7–10) will fill this in.</p>}
      </section>

      <section>
        <h2 className="mb-1 font-bold">Speaking, last 30 days</h2>
        <p className="mb-3 text-xs text-zinc-500">Strictness: {sp.strictness}{sp.suggest ? ` · ready for ${sp.suggest}` : ""}</p>
        <div className="grid grid-cols-2 gap-3">
          <Tile value={sp.say.attempts ? `${Math.round((sp.say.passed / sp.say.attempts) * 100)}%` : "–"} label={`say it, ${sp.say.attempts} tries`} />
          <Tile value={sp.tone.attempts ? `${Math.round((sp.tone.passed / sp.tone.attempts) * 100)}%` : "–"} label={`tones, ${sp.tone.attempts} tries`} />
        </div>
        {sp.toneConfusions.length > 0 && (
          <table className="mt-3 w-full text-sm">
            <thead><tr className="text-left text-xs text-zinc-500"><th>The tone was</th><th>You said it like</th><th className="text-right">Times</th></tr></thead>
            <tbody>{sp.toneConfusions.map((c) => <tr key={c.expected + c.heard}><td>{c.expected}</td><td>{c.heard}</td><td className="text-right">{c.n}</td></tr>)}</tbody>
          </table>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-bold">Missed most</h2>
        {s.weakest.length ? (
          <ul className="space-y-1 text-sm">
            {s.weakest.map((w) => (
              <li key={w.itemType + w.itemKey} className="flex justify-between">
                <span><span lang="th" className="font-[family-name:var(--font-thai)] text-lg">{w.itemKey.replace(/^(v|m|ld|tr|tl):/, "").replace(/:(short|long)$/, "")}</span> <span className="text-zinc-500">· {w.kind}</span></span>
                <span className="text-zinc-500">{w.count}×</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-zinc-500">Nothing missed lately.</p>}
        {s.weakest.length > 0 && <Link href="/practice" className="mt-4 inline-block rounded-2xl bg-amber-500 px-5 py-2 font-bold text-white">Practise these</Link>}
      </section>
    </div>
  );
}
