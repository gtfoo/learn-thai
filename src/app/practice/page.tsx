import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { practiceSet } from "@/lib/practice";
import { PracticeRunner } from "./runner";

export const metadata: Metadata = { title: "Practice · Learn Thai" };

export default function PracticePage() {
  return (
    <main className="flex flex-1 flex-col items-center px-4 pb-32 pt-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Finding your weak spots…</p>}>
        <Practice />
      </Suspense>
    </main>
  );
}

async function Practice() {
  await connection();
  const cards = practiceSet(new Date());
  if (!cards.length) {
    return (
      <div className="mt-16 max-w-md text-center">
        <h1 className="text-xl font-bold">No weak spots right now</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">Anything you get wrong in reviews or lessons shows up here to practise.</p>
        <Link href="/" className="mt-6 inline-block text-sm underline">Home</Link>
      </div>
    );
  }
  // A fresh session per visit. Next 16 keeps a visited page's state
  // (Activity), and a finished runner came back as "Practice done, 3 of 1".
  return <PracticeRunner key={crypto.randomUUID()} cards={cards} />;
}
