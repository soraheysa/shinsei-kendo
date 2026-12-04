"use client";

import { useEffect } from "react";

/** Registers the service worker (public/sw.js) in production only, so dev hot reload is never cached. */
export function RegisterSW() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  return null;
}
