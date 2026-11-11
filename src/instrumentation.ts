// Runs once when the server process starts. Migrations go here, not in a
// deploy step: the database lives in DATA_DIR, which only the running service
// is configured to see, and the release is already live by the time it starts.
//
// Measured 2026-11-11 on Next 16.4.6: `next build` does not call register(),
// so no build-phase skip is needed. If a later Next starts calling it at
// build time, the build will fail loudly on the unset DATA_DIR. That is the
// signal to add one, not a reason to add a guard nobody has seen fire.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { runMigrations } = await import("@/lib/migrate");
  const n = runMigrations();
  console.log(`migrations: ${n} applied`);
}
