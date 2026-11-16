import type { MetadataRoute } from "next";

// Makes the app installable on a phone's home screen (build plan, Phase 4).
// src/proxy.ts leaves this and the icons open: a browser fetches the
// manifest without the session cookie, and a redirect to /signin would make
// installing fail silently.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Learn Thai",
    short_name: "Learn Thai",
    description: "A personal Thai learning app",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#059669",
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
