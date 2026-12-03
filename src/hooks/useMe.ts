"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/games/client";
import { ME_CHANGED, playersApi } from "@/lib/players/client";
import type { MeResponse } from "@/lib/players/types";

/** The current player's profile (guest or account), refreshed when it changes. */
export function useMe() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // State is set only in promise callbacks, never synchronously inside the effect.
  const load = useCallback((isCurrent: () => boolean = () => true) => {
    return playersApi.me().then(
      (res) => {
        if (!isCurrent()) return;
        setMe(res);
        setError(null);
      },
      (err: unknown) => {
        if (isCurrent())
          setError(err instanceof ApiError ? err.message : "Couldn't load your stats.");
      },
    );
  }, []);

  useEffect(() => {
    let current = true;
    void load(() => current);
    const onChange = () => void load(() => current);
    window.addEventListener(ME_CHANGED, onChange);
    return () => {
      current = false;
      window.removeEventListener(ME_CHANGED, onChange);
    };
  }, [load]);

  return { me, error, reload: load, setMe };
}
