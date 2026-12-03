"use client";

import { useEffect } from "react";

/** Registers the offline-practice service worker (production only: dev rebuilds constantly). */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((err) => {
      console.warn("[pwa] service worker registration failed", err);
    });
  }, []);
  return null;
}
