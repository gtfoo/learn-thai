import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, expect, test } from "vitest";
import type { NextRequest } from "next/server";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-thai-audio-"));
const good = "a".repeat(64) + ".mp3";
let GET: typeof import("@/app/audio/[file]/route").GET;

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  fs.mkdirSync(path.join(dir, "audio"));
  fs.writeFileSync(path.join(dir, "audio", good), Buffer.from("ID3fake"));
  fs.writeFileSync(path.join(dir, "secret.txt"), "not audio");
  GET = (await import("@/app/audio/[file]/route")).GET;
});

const get = (file: string) => GET({} as NextRequest, { params: Promise.resolve({ file }) } as never);

test("serves an existing file as immutable mp3", async () => {
  const r = await get(good);
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toBe("audio/mpeg");
  expect(r.headers.get("cache-control")).toContain("immutable");
  expect(Buffer.from(await r.arrayBuffer()).toString()).toBe("ID3fake");
});

test("a missing file is a 404, not an error", async () => {
  expect((await get("b".repeat(64) + ".mp3")).status).toBe(404);
});

test.each(["../secret.txt", "..%2Fsecret.txt", "secret.txt", "A".repeat(64) + ".mp3", good + "/..", ""])(
  "rejects %s before touching the filesystem",
  async (name) => {
    expect((await get(name)).status).toBe(404);
  },
);
