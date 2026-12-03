import { call } from "@/lib/games/client";
import type { BoardName, LeaderboardView, MeResponse } from "./types";

/** Typed client for the player API (stats, nickname, leaderboards). */
export const playersApi = {
  me: () => call<MeResponse>("/api/me"),
  setNickname: (nickname: string) => call<MeResponse>("/api/me", { nickname }),
  /** After signing in: fold this browser's guest progress into the account. */
  merge: () => call<MeResponse>("/api/me/merge", {}),
  leaderboard: (board: BoardName) =>
    call<LeaderboardView>(`/api/leaderboard?board=${encodeURIComponent(board)}`),
};

/** Lets the header and pages refresh after sign-in, sign-out or a nickname change. */
export const ME_CHANGED = "hm:me-changed";
export function announceMeChanged() {
  window.dispatchEvent(new Event(ME_CHANGED));
}
