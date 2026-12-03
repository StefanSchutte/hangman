import type { Metadata } from "next";
import { PracticeGame } from "@/components/game/PracticeGame";

export const metadata: Metadata = {
  title: "Practice",
  description: "Offline practice: play Hangman without a connection. Doesn't count for XP.",
};

/** Offline-capable practice mode (the service worker serves this page when offline). */
export default function PracticePage() {
  return <PracticeGame />;
}
