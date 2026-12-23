"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      // Purge any stale HTML/RSC cache from previous SW versions
      if ("caches" in window) {
        caches.keys().then((keys) => {
          for (const key of keys) {
            if (key.includes("v1") || key.includes("dwsa-cache")) {
              caches.delete(key);
            }
          }
        });
      }

      window.addEventListener("load", () => {
        navigator.serviceWorker
          .register("/sw.js")
          .then((reg) => {
            reg.update();
          })
          .catch((err) => {
            console.warn("[PWA] Service Worker notice:", err);
          });
      });
    }
  }, []);

  return null;
}
