import type { Metadata, Viewport } from "next";
import { Geist, Sarabun } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
// Geist has no Thai glyphs, and script comes first everywhere in this app.
// LOOPED, deliberately: loopless faces (Noto Sans Thai, most UI fonts) drop the
// head loops that tell ถ from ภ and ข from ช, which is what a learner most
// needs to see. Owner's call, 2026-11-11. Do not swap in a loopless face.
// Sarabun since 2026-11-18 (owner): looped with thin, even strokes you can
// follow, and the standard face of Thai school and government documents.
// Shipped by next/font, never a local-font stack: a phone has no Leelawadee,
// and falls through to a loopless face. Learning text is regular weight
// (globals.css); 600 is loaded only so Thai inside bold UI text is not faked.
const thai = Sarabun({ variable: "--font-thai", subsets: ["thai", "latin"], weight: ["400", "600"] });

export const metadata: Metadata = {
  title: "Learn Thai",
  description: "A personal Thai learning app",
  // iOS: open from the home screen without the browser bar.
  appleWebApp: { capable: true, title: "Learn Thai", statusBarStyle: "default" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#059669" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${thai.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
