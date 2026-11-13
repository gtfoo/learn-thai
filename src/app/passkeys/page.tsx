import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { currentOwner, passkeysEnabled } from "@/auth";
import { listPasskeys } from "@/server/auth-adapter";
import { PasskeyButton } from "@/app/signin/passkey-button";
import { RemovePasskey } from "./remove";

export const metadata: Metadata = { title: "Passkeys · Learn Thai" };

export default function PasskeysPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-10">
      <header className="mb-6 flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">Passkeys</h1>
        <Link href="/" className="text-sm text-zinc-600 underline dark:text-zinc-400">Home</Link>
      </header>
      <Suspense fallback={null}>
        <Passkeys />
      </Suspense>
    </main>
  );
}

async function Passkeys() {
  await connection();
  if (!passkeysEnabled) redirect("/");
  const owner = await currentOwner();
  if (!owner) redirect("/signin");
  const keys = listPasskeys(owner.id);
  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        A passkey signs you in on this device with your fingerprint, face or PIN. The email link always works too.
      </p>
      <PasskeyButton action="register" label="Add a passkey on this device" redirectTo="/passkeys" />
      <ul className="space-y-2">
        {keys.map((k) => (
          <li key={k.credentialId} className="flex items-center justify-between rounded-xl border border-zinc-200 px-4 py-3 text-sm dark:border-zinc-800">
            <span>Added {k.addedOn}{k.synced ? " · synced" : ""}</span>
            <RemovePasskey credentialId={k.credentialId} />
          </li>
        ))}
        {keys.length === 0 && <li className="text-sm text-zinc-500">No passkeys yet.</li>}
      </ul>
    </div>
  );
}
