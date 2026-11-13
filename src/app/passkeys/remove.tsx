"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function RemovePasskey({ credentialId }: { credentialId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() =>
        start(async () => {
          await fetch("/api/passkeys", { method: "DELETE", body: JSON.stringify({ credentialId }) });
          router.refresh();
        })
      }
      className="text-red-600 underline disabled:opacity-50"
    >
      Remove
    </button>
  );
}
