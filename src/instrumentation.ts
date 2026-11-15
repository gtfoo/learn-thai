// Runs once when the server process starts: migrations, then the content
// import. Both belong here rather than in a deploy step, because the database
// lives in DATA_DIR, which only the running service is configured to see.
//
// Measured 2026-11-11 on Next 16.4.6: `next build` does not call register(),
// so no build-phase skip is needed. If a later Next starts calling it at
// build time, the build will fail loudly on the unset DATA_DIR. That is the
// signal to add one, not a reason to add a guard nobody has seen fire.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { runMigrations } = await import("@/lib/migrate");
  console.log(`migrations: ${runMigrations()} applied`);
  const { importWords } = await import("@/lib/content");
  const r = importWords();
  console.log(`content: ${r.words} words (${r.inserted} new), ${r.cardsCreated} card(s) created`);
  const { importSentences } = await import("@/lib/content");
  const si = importSentences();
  console.log(`sentences: ${si.sentences} (${si.inserted} new), ${si.cardsCreated} card(s) created${si.skipped.length ? `, ${si.skipped.length} skipped: words missing` : ""}`);
  const { importLetters } = await import("@/lib/path");
  console.log(`script: ${importLetters()} letters and vowel forms`);
}
