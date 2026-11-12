import Link from "next/link";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <h1 lang="th" className="font-[family-name:var(--font-thai)] text-5xl font-semibold">
        สวัสดีครับ
      </h1>
      <p className="text-lg text-zinc-600 dark:text-zinc-400">Learn Thai — Phase 1 in progress. Daily reviews are next.</p>
      <Link href="/words" className="rounded-lg border border-zinc-300 px-4 py-2 font-medium dark:border-zinc-700">
        Your words
      </Link>
    </main>
  );
}
