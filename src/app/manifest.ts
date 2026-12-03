import type { MetadataRoute } from "next";

/** Installable app (PWA). The service worker (public/sw.js) adds offline practice. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lexicon Gallows",
    short_name: "Gallows",
    description: "Cheat-proof Hangman with levelled words, daily challenges and AI hints.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#15140f",
    theme_color: "#15140f",
    categories: ["games", "education"],
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Daily challenge", url: "/daily" },
      { name: "Practice offline", url: "/practice" },
    ],
  };
}
