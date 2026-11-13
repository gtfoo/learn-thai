import type { Metadata } from "next";
import Link from "next/link";
import { LINK_MINUTES } from "@/auth";

export const metadata: Metadata = { title: "Check your email · Learn Thai" };

// The same page whatever address was typed: saying "not allowed" would let a
// stranger find out which address is the owner's.
export default function CheckEmail() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">Check your email</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        If that address can sign in here, a link is on its way. It works once and expires in {LINK_MINUTES} minutes.
      </p>
      <Link href="/signin" className="text-sm text-zinc-500 underline">
        Back
      </Link>
    </main>
  );
}
