import { connection } from "next/server";
import { rawDb } from "@/lib/db";
import { appliedMigrations } from "@/lib/migrate";

// Proves what a status code alone cannot: the native binding loads under this
// Node, DATA_DIR is honoured, the database answers, and the schema is applied.
// Deliberately reports no paths.
export async function GET() {
  await connection();
  try {
    const row = rawDb().prepare("select 1 as ok").get() as { ok: number };
    const migrations = appliedMigrations();
    const ok = row.ok === 1 && migrations > 0;
    return Response.json({ ok, migrations, node: process.version }, { status: ok ? 200 : 503 });
  } catch (err) {
    console.error("health: database check failed", err);
    return Response.json({ ok: false }, { status: 503 });
  }
}
