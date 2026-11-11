import { connection } from "next/server";
import { rawDb } from "@/lib/db";

// Proves the three things a status code alone cannot: the native binding
// loads under this Node, DATA_DIR is honoured, and the database answers.
// Deliberately reports no paths.
export async function GET() {
  await connection();
  try {
    const row = rawDb().prepare("select 1 as ok").get() as { ok: number };
    return Response.json({ ok: row.ok === 1, node: process.version });
  } catch (err) {
    console.error("health: database check failed", err);
    return Response.json({ ok: false }, { status: 503 });
  }
}
