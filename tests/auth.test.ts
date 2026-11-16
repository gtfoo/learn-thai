import { NextRequest } from "next/server";
import { afterEach, describe, expect, test } from "vitest";
import { authConfig, isOwnerEmail, ownerEmail, requireOwner } from "@/auth";
import { config as proxyConfig, proxy } from "@/proxy";

const OWNER = "owner@example.com";
afterEach(() => {
  delete process.env.OWNER_EMAIL;
});

describe("the owner allowlist", () => {
  test("the owner is allowed, normalised for case and whitespace", () => {
    process.env.OWNER_EMAIL = "  Owner@Example.com ";
    expect(ownerEmail()).toBe(OWNER);
    expect(isOwnerEmail(" OWNER@example.COM")).toBe(true);
  });

  test("anyone else is refused", () => {
    process.env.OWNER_EMAIL = OWNER;
    expect(isOwnerEmail("someone@example.com")).toBe(false);
  });

  test.each([undefined, null, "", "   "])("with OWNER_EMAIL unset, %j is refused", (email) => {
    // The classic hole: "no owner" and "no email" comparing equal.
    expect(isOwnerEmail(email)).toBe(false);
  });
});

describe("the signIn callback", () => {
  const signInCb = authConfig.callbacks!.signIn!;
  const call = (email: string, verificationRequest: boolean) =>
    signInCb({ user: { email }, account: null, email: { verificationRequest } } as never);

  test("the owner may request and use a link", async () => {
    process.env.OWNER_EMAIL = OWNER;
    expect(await call(OWNER, true)).toBe(true);
    expect(await call(OWNER, false)).toBe(true);
  });

  test("a stranger's request lands on the same check-email page, and nothing is sent", async () => {
    process.env.OWNER_EMAIL = OWNER;
    expect(await call("stranger@example.com", true)).toBe("/signin/check-email");
  });

  test("a stranger can never complete a sign-in", async () => {
    process.env.OWNER_EMAIL = OWNER;
    expect(await call("stranger@example.com", false)).toBe(false);
  });
});

describe("the write boundary", () => {
  test("requireOwner refuses when no one is signed in", async () => {
    await expect(requireOwner()).rejects.toThrow(/not signed in/);
  });
});

describe("the proxy", () => {
  test("a signed-out request is redirected to sign-in, remembering where it was going", async () => {
    const res = await proxy(new NextRequest("http://localhost/words"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost/signin?from=%2Fwords");
  });

  // Next compiles the matcher with path-to-regexp; this mirrors the same
  // negative lookahead. The live check over real DNS is the final word.
  const gated = (p: string) => new RegExp(`^${proxyConfig.matcher[0]}$`).test(p);
  test.each(["/", "/words", "/passkeys", "/audio/" + "a".repeat(64) + ".mp3"])("%s is gated", (p) => {
    expect(gated(p)).toBe(true);
  });
  test.each(["/signin", "/signin/check-email", "/api/auth/callback/resend", "/api/health", "/_next/static/chunks/x.js", "/manifest.webmanifest", "/icon/192", "/icon/512", "/apple-icon"])(
    "%s stays open",
    (p) => {
      expect(gated(p)).toBe(false);
    },
  );
});
