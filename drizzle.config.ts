import { defineConfig } from "drizzle-kit";

// Generates SQL into drizzle/, which is committed and shipped in each release.
// Migrations are applied by the app at startup (src/lib/migrate.ts), never by
// drizzle-kit against the live database.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
