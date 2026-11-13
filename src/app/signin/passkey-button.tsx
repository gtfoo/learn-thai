"use client";

import { signIn } from "next-auth/webauthn";
import { useState } from "react";

export function PasskeyButton({ action, label, redirectTo = "/" }: { action?: "register"; label: string; redirectTo?: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        onClick={async () => {
          setError(null);
          try {
            await signIn("passkey", { ...(action ? { action } : {}), redirectTo });
          } catch {
            setError(action ? "That passkey was not added." : "No passkey worked. Use the email link instead.");
          }
        }}
        className="w-full rounded-xl border border-zinc-300 py-3 font-medium dark:border-zinc-700"
      >
        {label}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </>
  );
}
