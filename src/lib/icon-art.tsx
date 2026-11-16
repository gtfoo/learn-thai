import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// The app icon: ก, in the looped face the app teaches with, white on the
// app's green. Drawn at build time (icons are statically generated), so the
// font is read from the repository, never at request time.
// `pad` keeps the letter inside the safe zone for "maskable" icons, which
// phones crop to a circle or a squircle.
export async function iconResponse(size: number, pad = 0.18) {
  const font = await readFile(join(process.cwd(), "src/app/fonts/NotoSansThaiLooped-Bold.ttf"));
  // Offsets are fractions of the font size, measured from the rendered glyph
  // (centre and maskable safe circle checked by pixel bounding box, 2026-11-16).
  const fs = size * (1 - 2 * pad) * 1.5;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#059669" }}>
        {/* Thai fonts reserve room above the letter for tone marks, so the glyph
            sits low in its line box: lifted by measurement, so it is centred. */}
        <div style={{ fontSize: fs, color: "white", fontFamily: "Thai", lineHeight: 1, marginTop: -fs * 0.33, marginLeft: fs * 0.04 }}>ก</div>
      </div>
    ),
    { width: size, height: size, fonts: [{ name: "Thai", data: font, weight: 700, style: "normal" }] },
  );
}
