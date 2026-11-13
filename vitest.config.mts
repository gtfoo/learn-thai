import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // next-auth imports "next/server" without an extension, which Node's ESM
    // loader rejects; Next's bundler resolves it at build time. Inlining lets
    // vite resolve it the same way in tests.
    server: { deps: { inline: ["next-auth"] } },
  },
});
