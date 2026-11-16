import { NextResponse, type NextRequest } from "next/server";
import { authConfigured, currentOwner } from "@/auth";

/**
 * Every page needs the owner signed in (owner's decision, 2026-11-13).
 * Signed out, every request is redirected to /signin.
 *
 * A convenience, not the boundary. Next's docs warn that a matcher change can
 * silently drop proxy coverage, so every write also calls requireOwner()
 * itself (src/app/review/actions.ts).
 *
 * Open: the sign-in pages, Auth.js's own endpoints, Next's static assets,
 * the web manifest and app icons (fetched without the session cookie, so a
 * redirect would silently break home-screen install), and /api/health. The on-box deploy check calls that from localhost; it reveals
 * only ok, the migration count and the Node version.
 */
export async function proxy(request: NextRequest) {
  if (authConfigured() && (await currentOwner())) return NextResponse.next();
  const url = new URL("/signin", request.nextUrl);
  if (request.nextUrl.pathname !== "/") url.searchParams.set("from", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!signin|api/auth|api/health|_next/static|_next/image|favicon.ico|manifest.webmanifest|icon|apple-icon).*)"],
};
