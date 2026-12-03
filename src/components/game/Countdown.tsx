"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ClockIcon } from "@/components/icons";

const MINUTE = 60_000;

function subscribeMinutes(onChange: () => void) {
  const id = setInterval(onChange, 15_000);
  return () => clearInterval(id);
}

/** The current time rounded down to the minute; null during server rendering. */
function useMinuteClock(): number | null {
  return useSyncExternalStore(
    subscribeMinutes,
    () => Math.floor(Date.now() / MINUTE) * MINUTE,
    () => null,
  );
}

/**
 * Counts down to a local deadline. The server owns the real clock; when this reaches zero
 * it calls onExpire so the page can fetch the (now lost) game.
 */
export function Countdown({
  deadline,
  onExpire,
  onTick,
}: {
  deadline: number;
  onExpire: () => void;
  /** Called each second in the last 10 seconds (for a ticking sound). */
  onTick?: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef<number | null>(null);
  const tickedAt = useRef<number | null>(null);
  const left = Math.max(0, deadline - now);
  const seconds = Math.ceil(left / 1000);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (left === 0 && fired.current !== deadline) {
      fired.current = deadline;
      // Small grace period so the server's clock has certainly passed the deadline too.
      const t = setTimeout(onExpire, 400);
      return () => clearTimeout(t);
    }
  }, [left, deadline, onExpire]);

  const urgent = seconds <= 10;
  useEffect(() => {
    // One tick per second, even if onTick changes identity in between.
    if (urgent && seconds > 0 && tickedAt.current !== seconds) {
      tickedAt.current = seconds;
      onTick?.();
    }
  }, [urgent, seconds, onTick]);

  const label = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <span
      className={`rounded-sm px-3 py-1 font-mono tabular-nums ring-1 ${urgent ? "bg-bad-soft text-bad ring-bad" : "bg-card ring-line"}`}
      role="timer"
      aria-label={`${seconds} seconds left`}
    >
      <ClockIcon className="-mt-0.5 mr-1 inline" />
      {label}
    </span>
  );
}

/** Live "next daily in 5h 12m" countdown to midnight UTC. */
export function NextDailyIn() {
  const now = useMinuteClock();
  if (now === null) return null;
  const left = 86_400_000 - (now % 86_400_000);
  const h = Math.floor(left / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  return (
    <span>
      Next daily word in {h}h {m}m
    </span>
  );
}
