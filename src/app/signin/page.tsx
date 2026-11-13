import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { authConfigured, currentOwner, LINK_MINUTES, passkeysEnabled, signIn } from "@/auth";
import { PasskeyButton } from "./passkey-button";

export const metadata: Metadata = { title: "Sign in · Learn Thai" };

export default function SignInPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-16">
      <h1 lang="th" className="text-center font-[family-name:var(--font-thai)] text-4xl">
        สวัสดี
      </h1>
      <Suspense fallback={null}>
        <SignIn />
      </Suspense>
    </main>
  );
}

async function SignIn() {
  await connection();
  if (await currentOwner()) redirect("/");
  if (!authConfigured()) {
    return <p className="text-center text-sm text-zinc-500">Sign-in is not configured on this server yet.</p>;
  }
  return (
    <div className="space-y-3">
      {passkeysEnabled && <PasskeyButton label="Sign in with a passkey" />}
      <form
        action={async (formData: FormData) => {
          "use server";
          await signIn("resend", { email: String(formData.get("email") ?? ""), redirectTo: "/" });
        }}
        className="space-y-3"
      >
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="Your email"
          className="w-full rounded-xl border border-zinc-300 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button type="submit" className="w-full rounded-xl bg-zinc-900 py-3 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
          Email me a link
        </button>
        <p className="text-center text-xs text-zinc-500">The link works once and expires in {LINK_MINUTES} minutes.</p>
      </form>
    </div>
  );
}
