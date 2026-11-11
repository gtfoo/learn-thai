import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import path from "node:path";
import { db, rawDb } from "@/lib/db";

// drizzle/ sits at the root in dev and at the release root on the droplet
// (CI copies it into the standalone bundle, and server.js chdirs there).
export const MIGRATIONS_DIR = path.join(process.cwd(), "drizzle");

export function runMigrations(folder: string = MIGRATIONS_DIR): number {
  migrate(db(), { migrationsFolder: folder });
  return appliedMigrations();
}

export function appliedMigrations(): number {
  const row = rawDb()
    .prepare("select count(*) as n from sqlite_master where type = 'table' and name = '__drizzle_migrations'")
    .get() as { n: number };
  if (row.n === 0) return 0;
  return (rawDb().prepare("select count(*) as n from __drizzle_migrations").get() as { n: number }).n;
}
