import type { NextRequest } from "next/server";
import { currentOwner, passkeysEnabled } from "@/auth";
import { removePasskey } from "@/server/auth-adapter";

/** Revoke one of the owner's passkeys. The user comes from the session, never the request. */
export async function DELETE(req: NextRequest) {
  if (!passkeysEnabled) return Response.json({ error: "not found" }, { status: 404 });
  const owner = await currentOwner();
  if (!owner) return Response.json({ error: "not signed in" }, { status: 401 });
  const { credentialId } = ((await req.json().catch(() => ({}))) ?? {}) as { credentialId?: string };
  if (!credentialId?.trim()) return Response.json({ error: "credentialId is required" }, { status: 400 });
  return removePasskey(owner.id, credentialId.trim())
    ? Response.json({ ok: true })
    : Response.json({ error: "no such passkey" }, { status: 404 });
}
