import { iconResponse } from "@/lib/icon-art";

// /icon/192 and /icon/512, for the web manifest (home-screen install) and the favicon.
export function generateImageMetadata() {
  return [
    { id: "192", size: { width: 192, height: 192 }, contentType: "image/png" },
    { id: "512", size: { width: 512, height: 512 }, contentType: "image/png" },
  ];
}

export default async function Icon({ id }: { id: Promise<string> }) {
  return iconResponse(Number(await id));
}
