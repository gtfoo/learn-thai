import { connection } from "next/server";
import { Suspense } from "react";
import { toneDrill } from "@/lib/tone-drill";
import { ToneDrillRunner } from "./runner";

export const metadata = { title: "Tone drill · Learn Thai" };

export default function TonesPage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  return (
    <main className="flex flex-1 flex-col items-center gap-6 px-4 pb-32 pt-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <Drill searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Drill({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  await connection();
  const n = Number((await searchParams).n);
  const round = Number.isInteger(n) && n >= 0 && n < 1000 ? n : 0;
  return <ToneDrillRunner key={crypto.randomUUID()} round={round} questions={toneDrill(new Date(), round)} />;
}
