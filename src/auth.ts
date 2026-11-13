/**
 * Signing in: one owner, a magic link, and optional passkeys.
 *
 * Modelled on the sibling apps, on the owner's instruction (2026-11-13):
 * indie-degree's single-owner allowlist, and 1-percent-more-fluent's passkeys
 * with their takeover guard. Everything in this app needs the owner signed
 * in; the proxy (src/proxy.ts) redirects everyone else to /signin, and every
 * write re-checks isOwner() on the server, because Next's own docs warn that
 * proxy coverage can silently drop out.
 *
 * Magic link, no passwords: "forgot password" is an email anyway. Sessions
 * are JWTs (no session table), a year long, since this is one person's study
 * app on their own devices.
 */
import NextAuth, { type NextAuthConfig } from "next-auth";
import Passkey from "next-auth/providers/passkey";
import Resend from "next-auth/providers/resend";
import { rawDb } from "@/lib/db";
import { SqliteAdapter } from "@/server/auth-adapter";

export const LINK_MINUTES = 15;
const YEAR_SECONDS = 365 * 24 * 60 * 60;

/** The single account allowed to exist. No default: unset means nobody can sign in. */
export function ownerEmail(): string | null {
  const raw = process.env.OWNER_EMAIL?.trim().toLowerCase();
  return raw ? raw : null;
}

export function isOwnerEmail(email: string | null | undefined): boolean {
  const owner = ownerEmail();
  return Boolean(owner) && email?.trim().toLowerCase() === owner;
}

function signInEmail(url: string) {
  const subject = "Your learn-thai sign-in link";
  const text = `Sign in to learn-thai:\n\n${url}\n\nThis link works once and expires in ${LINK_MINUTES} minutes. If you did not ask for it, ignore this email.`;
  const html = `<div style="font-family:system-ui,sans-serif;max-width:480px">
<p style="font-size:16px">Sign in to <b>learn-thai</b>:</p>
<p><a href="${url}" style="display:inline-block;padding:12px 20px;background:#111;color:#fff;border-radius:10px;text-decoration:none">Sign in</a></p>
<p style="color:#666;font-size:13px">This link works once and expires in ${LINK_MINUTES} minutes. If you did not ask for it, ignore this email.</p></div>`;
  return { subject, text, html };
}

const providers: NextAuthConfig["providers"] = [];

if (process.env.AUTH_RESEND_KEY) {
  providers.push(
    Resend({
      apiKey: process.env.AUTH_RESEND_KEY,
      // Must be a domain verified in Resend; an unverified sender fails silently.
      from: process.env.AUTH_EMAIL_FROM ?? "login@gtfoo.com",
      name: "learn-thai sign-in link",
      maxAge: LINK_MINUTES * 60,
      async sendVerificationRequest({ identifier: to, url, provider }) {
        const { subject, html, text } = signInEmail(url);
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${provider.apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: provider.from, to, subject, html, text }),
        });
        // Throw rather than pretend: "check your email" for an unsent email is a lie.
        if (!res.ok) throw new Error(`Resend: ${(await res.text()).slice(0, 300)}`);
      },
    }),
  );
}

/** Passkeys are opt-in (experimental in Auth.js) and need the email route as their way in. */
export const passkeysEnabled = Boolean(process.env.AUTH_PASSKEYS) && providers.length > 0;

if (passkeysEnabled) {
  providers.push(
    Passkey({
      // fluent's takeover guard: never mint an account from a passkey alone.
      // The default registers a new, unverified account for an unseen address;
      // returning null means a passkey can only be ADDED by someone already
      // signed in by email, while signing in with an existing one stays open.
      getUserInfo: async (options, request) => {
        const email =
          request.method === "POST"
            ? (request.body?.email as string | undefined)
            : (request.query?.email as string | undefined);
        if (!email) return null;
        const user = await options.adapter?.getUserByEmail?.(email);
        return user ? { user, exists: true } : null;
      },
    }),
  );
}

export const authConfig: NextAuthConfig = {
  adapter: SqliteAdapter(),
  providers,
  experimental: { enableWebAuthn: passkeysEnabled },
  session: { strategy: "jwt", maxAge: YEAR_SECONDS },
  pages: { signIn: "/signin", verifyRequest: "/signin/check-email", error: "/signin" },
  callbacks: {
    /**
     * The allowlist, enforced when a link is REQUESTED as well as when it is
     * used, so this app is never a way to send mail to arbitrary addresses.
     * A non-owner's request is sent to the same "check your email" page as the
     * owner's, rather than Auth.js's access-denied page, which would tell a
     * stranger the address is not the owner's.
     */
    async signIn({ user, email }) {
      if (isOwnerEmail(user?.email)) return true;
      return email?.verificationRequest ? "/signin/check-email" : false;
    },
    async jwt({ token, user }) {
      if (user?.email) token.email = user.email;
      return token;
    },
    async session({ session, token }) {
      if (typeof token.email === "string") session.user.email = token.email;
      return session;
    },
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);

/** Is signing in usable at all? auth() throws without AUTH_SECRET, so callers check first. */
export function authConfigured(): boolean {
  return Boolean(process.env.AUTH_SECRET) && providers.length > 0 && Boolean(ownerEmail());
}

/** The signed-in owner, or null. Never throws for a missing configuration. */
export async function currentOwner(): Promise<{ id: string; email: string } | null> {
  if (!authConfigured()) return null;
  const s = await auth();
  const email = s?.user?.email;
  if (!isOwnerEmail(email)) return null;
  // JWT sessions carry no user id by default; read it rather than trust an empty field.
  const row = rawDb().prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: string } | undefined;
  return row ? { id: row.id, email: email! } : null;
}

/** The boundary every write checks, on the server, never trusting the UI or the proxy. */
export async function requireOwner(): Promise<{ id: string; email: string }> {
  const owner = await currentOwner();
  if (!owner) throw new Error("not signed in");
  return owner;
}
