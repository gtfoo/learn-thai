import type { Metadata, Viewport } from "next";
import { Geist, Noto_Sans_Thai } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
// Geist has no Thai glyphs. Script comes first everywhere in this app, so the
// Thai face is not optional.
const notoThai = Noto_Sans_Thai({ variable: "--font-thai", subsets: ["thai"] });

export const metadata: Metadata = {
  title: "Learn Thai",
  description: "A personal Thai learning app",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${notoThai.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
