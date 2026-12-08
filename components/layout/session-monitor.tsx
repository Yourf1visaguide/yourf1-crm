"use client";

import { useEffect } from "react";

export function SessionMonitor() {
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function check() {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      try {
        const response = await fetch("/api/me/status", { cache: "no-store", signal: controller.signal });
        if (response.status === 401 && !controller.signal.aborted) window.location.replace("/login");
      } catch {
        // Offline tabs check again when the connection returns.
      } finally {
        pending = false;
      }
    }
    void check();
    const interval = window.setInterval(check, 15000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    window.addEventListener("crm:session-check", check);
    window.addEventListener("pageshow", check);
    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      window.removeEventListener("crm:session-check", check);
      window.removeEventListener("pageshow", check);
    };
  }, []);
  return null;
}
