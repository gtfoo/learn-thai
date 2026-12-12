import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { pathState } from "@/lib/path";
import { UNITS } from "@/lib/lessons";
import { session, SITTING } from "@/lib/srs";
import { REST_DAYS_PER_WEEK, streakNow, WEEKLY_GOAL } from "@/lib/streak";
import { weakSpots } from "@/lib/practice";

const DOW = ["M", "T", "W", "T", "F", "S", "S"];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-md px-4 pb-16 pt-8">
      <h1 lang="th" className="font-[family-name:var(--font-thai)] text-4xl font-semibold">สวัสดี</h1>
      <Suspense fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

async function Dashboard() {
  await connection();
  const now = new Date();
  const st = streakNow(now);
  const s = session(now);
  const remaining = s.due + s.newLeft + s.newSentencesLeft;
  const units = pathState();
  const weak = weakSpots(now);
  const topCategory = Object.entries(weak.byCategory).sort((a, b) => b[1] - a[1])[0];

  // The next thing on the path: the first open unit not yet done, and in it
  // its first open lesson not yet passed (the check first, if never tried).
  const kindOf = (id: string) => UNITS.find((u) => u.id === id);
  const script = units.filter((u) => u.track === "script" && !kindOf(u.id)?.optional);
  const unit = script.find((u) => u.available && !u.known);
  // Tone units teach something new (2026-12-12: none started, and tones decide
  // whether you are understood), so they start with lesson 1, not the test-out.
  const tonal = ["mark", "livedead", "rule", "listen", "read"].includes(kindOf(unit?.id ?? "")?.kind ?? "");
  const lesson = unit?.lessons.find((l) => l.available && !l.passed && (!tonal || l.kind === "lesson"));
  const unitNo = unit ? script.findIndex((u) => u.id === unit.id) + 1 : 0;
  // The words track has its own next lesson: skip the test-out, since its words are new.
  const wordUnits = units.filter((u) => u.track === "words");
  const wUnit = wordUnits.find((u) => u.available && !u.known);
  const wLesson = wUnit?.lessons.find((l) => l.kind === "lesson" && l.available && !l.passed);

  return (
    <div className="mt-6 space-y-4">
      <section className="rounded-3xl border-2 border-amber-200 p-5 dark:border-amber-900">
        <div className="flex items-baseline justify-between">
          <p className="text-3xl font-bold text-amber-600">{st.days}<span className="ml-2 text-base font-medium text-zinc-500">day streak</span></p>
          <p className="text-sm text-zinc-500">{st.activeThisWeek} of {WEEKLY_GOAL} days this week</p>
        </div>
        <div className="mt-4 grid grid-cols-7 gap-2">
          {st.week.map((d, i) => (
            <div key={d.day} className="text-center">
              <div className={`mx-auto h-8 w-8 rounded-full border-2 ${d.active ? "border-amber-500 bg-amber-400" : d.isToday ? "border-amber-400" : "border-zinc-200 dark:border-zinc-800"}`} />
              <p className={`mt-1 text-xs ${d.isToday ? "font-bold" : "text-zinc-500"}`}>{DOW[i]}</p>
            </div>
          ))}
        </div>
        {/* What is true, never a warning: rest days are applied for you. */}
        <p className="mt-3 text-xs text-zinc-500">Up to {REST_DAYS_PER_WEEK} rest days a week keep your streak, automatically.</p>
      </section>

      <Link href="/review" className="block rounded-3xl border-2 border-b-4 border-emerald-300 p-5 dark:border-emerald-800">
        <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Today&apos;s review</p>
        {remaining > 0 ? (
          <p className="mt-1 text-lg font-bold">{s.due} due · {s.newLeft} new word{s.newLeft === 1 ? "" : "s"}{s.newSentencesLeft ? ` · ${s.newSentencesLeft} new sentence${s.newSentencesLeft === 1 ? "" : "s"}` : ""}</p>
        ) : (
          <p className="mt-1 text-lg font-bold">Done for today ✓</p>
        )}
        <p className="text-sm text-zinc-500">{s.doneToday > 0 ? `${s.doneToday} answered today` : `Rounds of ${SITTING}, a few minutes each`}</p>
      </Link>

      {unit && lesson ? (
        <Link href={`/learn/${lesson.id}`} className="block rounded-3xl border-2 border-b-4 border-sky-300 p-5 dark:border-sky-800">
          <p className="text-xs font-bold uppercase tracking-wide text-sky-700 dark:text-sky-400">Continue your path</p>
          <p className="mt-1 text-lg font-bold">Unit {unitNo}: {unit.title}</p>
          <p className="text-sm text-zinc-500">{lesson.kind === "check" ? "Test out: skip the unit with 5 of 6" : `Lesson ${lesson.index}`}</p>
          {tonal && <p className="mt-2 text-sm text-sky-800 dark:text-sky-300">Tones decide whether Thai people understand you. This is the step that matters most now.</p>}
        </Link>
      ) : (
        <Link href="/learn" className="block rounded-3xl border-2 border-b-4 border-sky-300 p-5 dark:border-sky-800">
          <p className="text-xs font-bold uppercase tracking-wide text-sky-700 dark:text-sky-400">Your path</p>
          <p className="mt-1 text-lg font-bold">Every unit done ✓</p>
          <p className="text-sm text-zinc-500">Lessons stay open for practice</p>
        </Link>
      )}

      {wUnit && wLesson && (
        <Link href={`/learn/${wLesson.id}`} className="block rounded-3xl border-2 border-b-4 border-emerald-300 p-5 dark:border-emerald-800">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Learn new words</p>
          <p className="mt-1 text-lg font-bold">{wUnit.title}</p>
          <p className="text-sm text-zinc-500">Lesson {wLesson.index} of {wUnit.lessons.filter((l) => l.kind === "lesson").length} · they join your daily review once passed</p>
        </Link>
      )}

      {weak.items.length > 0 && (
        <Link href="/practice" className="block rounded-3xl border-2 border-b-4 border-amber-300 p-5 dark:border-amber-800">
          <p className="text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">Weak-spot practice</p>
          <p className="mt-1 text-lg font-bold">Most mistakes: {topCategory[0]}</p>
          <p className="text-sm text-zinc-500">{weak.items.length} item{weak.items.length === 1 ? "" : "s"} to practise · doesn&apos;t change your review schedule</p>
        </Link>
      )}

      <Link href="/tones" className="block rounded-3xl border-2 border-b-4 border-violet-300 p-5 dark:border-violet-800">
        <p className="text-xs font-bold uppercase tracking-wide text-violet-700 dark:text-violet-400">One-minute tone drill</p>
        <p className="mt-1 text-lg font-bold">Hear five syllables, pick the tone</p>
        <p className="text-sm text-zinc-500">New ones every day · practice only</p>
      </Link>

      <Link href="/speak" className="block rounded-3xl border-2 border-b-4 border-violet-300 p-5 dark:border-violet-800">
        <p className="text-xs font-bold uppercase tracking-wide text-violet-700 dark:text-violet-400">Speak</p>
        <p className="mt-1 text-lg font-bold">Say it out loud</p>
        <p className="text-sm text-zinc-500">Repeat words and sentences, and see your tones</p>
      </Link>

      <nav className="flex justify-between pt-2 text-sm text-zinc-500">
        <Link href="/learn" className="underline">All lessons</Link>
        <Link href="/words" className="underline">Your words</Link>
        <Link href="/stats" className="underline">Stats</Link>
        <Link href="/passkeys" className="underline">Passkeys</Link>
      </nav>
    </div>
  );
}
