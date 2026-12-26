"use client";

import { useEffect } from "react";

/**
 * No service worker is shipped with this app. Older deployments registered
 * one, and a stale worker can keep serving old HTML/chunks after a redeploy
 * (client-side exception / ChunkLoadError). Purge any existing registration
 * and its caches so the browser always loads the current deployment.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
    }
    if ("caches" in window) {
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.includes("dwsa") || k.includes("v1"))
              .map((k) => caches.delete(k))
          )
        )
        .catch(() => {});
    }
  }, []);

  return null;
}
