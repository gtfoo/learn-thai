import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone from the first commit: built in GitHub Actions, shipped as a
  // tarball, run as `node server.js` by systemd. Never `next start` as well.
  // better-sqlite3 is on Next's built-in serverExternalPackages list, so it is
  // traced into .next/standalone/node_modules with its compiled binding.
  output: "standalone",
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
