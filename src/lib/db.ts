import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import path from "node:path";

// State lives outside the app tree, always. DATA_DIR comes from the systemd
// unit (or .env.local in dev) and has NO fallback: an unset variable must fail
// loudly, not create an empty database inside the release directory, which
// the next deploy would then discard.
function dataDir(): string {
  const dir = process.env.DATA_DIR;
  if (!dir) throw new Error("DATA_DIR is not set; refusing to guess a database location");
  return dir;
}

let sqlite: Database.Database | undefined;

export function rawDb(): Database.Database {
  if (!sqlite) {
    sqlite = new Database(path.join(dataDir(), "learn-thai.db"));
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("foreign_keys = ON");
  }
  return sqlite;
}

export function db() {
  return drizzle(rawDb());
}
