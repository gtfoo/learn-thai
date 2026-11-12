import fs from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";

// Pre-generated word audio from DATA_DIR/audio, never from the release: a
// release is replaced on every deploy, and the files are spent ElevenLabs
// credit. Names are sha256 content hashes, so a file never changes under
// its URL and can be cached for a year.
const NAME = /^[0-9a-f]{64}\.mp3$/;

export async function GET(_req: NextRequest, ctx: RouteContext<"/audio/[file]">) {
  const { file } = await ctx.params;
  // The whole name must match, so "..", "/" and encoded variants cannot reach
  // the filesystem at all, rather than being cleaned up after the fact.
  if (!NAME.test(file)) return new Response("not found", { status: 404 });
  const dir = process.env.DATA_DIR;
  if (!dir) return new Response("DATA_DIR is not set", { status: 500 });
  try {
    const body = await fs.readFile(path.join(dir, "audio", file));
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(body.length),
        "Cache-Control": "private, max-age=31536000, immutable",
      },
    });
  } catch {
    // Missing audio is normal (not generated or not pushed yet); the page
    // still works as text.
    return new Response("not found", { status: 404 });
  }
}
