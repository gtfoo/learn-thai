import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { dialogueFor, dialogueOpen } from "@/lib/dialogues";
import { DialoguePlayer } from "./player";

export const metadata: Metadata = { title: "Dialogue · Learn Thai" };

export default function DialoguePage({ params }: PageProps<"/dialogue/[unit]">) {
  return (
    <main className="flex flex-1 flex-col items-center px-4 pb-32 pt-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <Dialogue params={params} />
      </Suspense>
    </main>
  );
}

async function Dialogue({ params }: { params: PageProps<"/dialogue/[unit]">["params"] }) {
  await connection();
  const { unit } = await params;
  const d = dialogueFor(unit);
  if (!d) notFound();
  if (!dialogueOpen(unit)) {
    return (
      <div className="mt-16 max-w-md text-center">
        <h1 className="text-xl font-bold">{d.title}</h1>
        <p className="mt-2 text-zinc-500">Finish the unit to unlock this conversation.</p>
        <Link href="/learn" className="mt-6 inline-block text-sm underline">Back to the path</Link>
      </div>
    );
  }
  // A fresh run per visit: Next 16 keeps a visited page's state (Activity).
  return <DialoguePlayer key={crypto.randomUUID()} d={d} />;
}
