import { iconResponse } from "@/lib/icon-art";

// iPhone and iPad "Add to Home Screen". iOS rounds the corners itself.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return iconResponse(180, 0.14);
}
