import type { Metadata } from "next";
import { Game } from "@/components/game/Game";

export const metadata: Metadata = {
  title: "Daily challenge",
  description: "One word for everyone today. One attempt. Share your result.",
};

/** The same word for every player each UTC day, picked on the server with a secret key. */
export default function DailyPage() {
  return <Game request={{ mode: "daily" }} />;
}
