import { ImageResponse } from "next/og";
import { IconArt } from "@/lib/pwa/icon-art";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** iOS home-screen icon (iOS rounds the corners itself). */
export default function AppleIcon() {
  return new ImageResponse(<IconArt size={180} inset={0.14} rounded={false} />, size);
}
