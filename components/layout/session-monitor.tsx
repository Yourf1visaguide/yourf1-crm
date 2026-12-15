"use client";

import { toast } from "@/components/ui/toast";
import { useEffect } from "react";

const SESSION_CHECK_MS = 60_000;

export function SessionMonitor() {
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    function offline() {
      toast.add({ type: "warning", title: "You're offline", description: "Reconnect before saving. Check any recent changes before submitting again." });
    }
    function online() {
      toast.add({ type: "info", title: "Connection restored" });
      void check();
    }
    async function check() {
      if (!navigator.onLine || pending || document.visibilityState === "hidden") return;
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
    if (!navigator.onLine) offline();
    void check();
    const interval = window.setInterval(check, SESSION_CHECK_MS);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    window.addEventListener("crm:session-check", check);
    return () => {
      controller.abort();
      clearInterval(interval);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      window.removeEventListener("crm:session-check", check);
    };
  }, []);
  return null;
}
