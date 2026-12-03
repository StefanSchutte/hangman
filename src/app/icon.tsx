import { ImageResponse } from "next/og";
import { IconArt } from "@/lib/pwa/icon-art";

/** App icons, served at /icon/<id>: a favicon size plus the PWA sizes (maskable included). */
const ICONS = {
  "32": { size: 32, inset: 0.06, rounded: true },
  "192": { size: 192, inset: 0.16, rounded: true },
  "512": { size: 512, inset: 0.16, rounded: true },
  maskable: { size: 512, inset: 0.24, rounded: false },
} as const;

export function generateImageMetadata() {
  return Object.entries(ICONS).map(([id, icon]) => ({
    id,
    contentType: "image/png",
    size: { width: icon.size, height: icon.size },
  }));
}

export default async function Icon({ id }: { id: Promise<string | number> }) {
  const icon = ICONS[String(await id) as keyof typeof ICONS] ?? ICONS["192"];
  return new ImageResponse(<IconArt size={icon.size} inset={icon.inset} rounded={icon.rounded} />, {
    width: icon.size,
    height: icon.size,
  });
}
