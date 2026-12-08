"use client";

import * as React from "react";
import type { Socket } from "socket.io-client";

import { ApiClientError } from "@/lib/api-client-response";
import { apiFetch } from "@/lib/api-fetch";
import { usePermission } from "@/providers/permission-provider";

import { CLIENT_EVENTS, REALTIME_EVENTS, type PresenceEvent, type PresenceSnapshotEvent, type RealtimeEvent } from "./events";

/**
 * The browser side of real-time (the "adapter"): one connection per tab, shared by every screen.
 * Screens never touch Socket.IO directly; they use useRealtimeEvent / useRealtimeStatus /
 * useIsOnline. Swapping Socket.IO for another provider means changing only this file + the server.
 *
 * Connection life:
 *  1. Ask Next.js for a ticket (checks the sign-in session).
 *  2. Connect with the ticket (WebSocket only).
 *  3. Every 8 minutes send a fresh ticket ("I'm still signed in"); the server drops us otherwise.
 *  4. Lost connection → try again after 2 s, 4 s, 8 s … up to 1 minute; at once when the tab
 *     becomes visible or the network comes back.
 * While not connected, screens refresh from the API on their own (every 3 minutes + on focus).
 */

export type RealtimeStatus = "connecting" | "connected" | "offline" | "disabled";

type Listener = (data: unknown) => void;

type RealtimeContextValue = {
  status: RealtimeStatus;
  subscribe: (event: RealtimeEvent | "reconnected", listener: Listener) => () => void;
};

const emptyOnline = new Set<string>();
const PresenceContext = React.createContext<ReadonlySet<string>>(emptyOnline);
const RealtimeContext = React.createContext<RealtimeContextValue | null>(null);

const RENEW_EVERY_MS = 8 * 60_000;
const MAX_BACKOFF_MS = 60_000;
const DISABLED_RETRY_MS = 10 * 60_000;

async function fetchTicket() {
  return (await apiFetch<{ ticket: string; url: string }>("/api/realtime/ticket", { method: "POST" })).data;
}

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const allowed = usePermission("CHAT_USE");
  const [status, setStatus] = React.useState<RealtimeStatus>("connecting");
  const [online, setOnline] = React.useState<ReadonlySet<string>>(() => new Set());
  const listeners = React.useRef(new Map<string, Set<Listener>>());

  const emitLocal = React.useCallback((event: string, data: unknown) => {
    listeners.current.get(event)?.forEach((listener) => listener(data));
  }, []);

  React.useEffect(() => {
    if (!allowed) return;
    let socket: Socket | null = null;
    let stopped = false;
    let connecting = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let renewTimer: ReturnType<typeof setInterval> | undefined;
    let connectedBefore = false;

    const clearTimers = () => {
      clearTimeout(retryTimer);
      clearInterval(renewTimer);
    };

    const scheduleRetry = (delay?: number) => {
      if (stopped) return;
      clearTimeout(retryTimer);
      attempt += 1;
      const wait = delay ?? Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.min(attempt, 6));
      retryTimer = setTimeout(connect, wait);
    };

    const dropSocket = () => {
      clearInterval(renewTimer);
      socket?.removeAllListeners();
      socket?.disconnect();
      socket = null;
    };

    async function connect() {
      if (stopped || socket || connecting) return;
      connecting = true;
      let openSocket: typeof import("socket.io-client").io;
      let ticket: { ticket: string; url: string };
      try {
        ticket = await fetchTicket();
        openSocket = (await import("socket.io-client")).io;
      } catch (error) {
        if (stopped) return;
        if (error instanceof ApiClientError && error.status === 401) {
          stopped = true;
          return;
        }
        // 503 = real-time not set up on this server: polling only, check again much later.
        const disabled = error instanceof ApiClientError && error.status === 503;
        setStatus(disabled ? "disabled" : "offline");
        scheduleRetry(disabled ? DISABLED_RETRY_MS : undefined);
        return;
      } finally {
        connecting = false;
      }
      if (stopped) return;

      const current = openSocket(ticket.url || undefined, {
        path: "/socket.io/",
        transports: ["websocket"],
        query: { ticket: ticket.ticket },
        reconnection: false, // we reconnect ourselves: every attempt needs a new ticket
        timeout: 10_000,
      });
      socket = current;

      current.on("connect", () => {
        attempt = 0;
        setStatus("connected");
        // Catch up on anything missed while disconnected.
        if (connectedBefore) emitLocal("reconnected", null);
        connectedBefore = true;
        clearInterval(renewTimer);
        renewTimer = setInterval(async () => {
          try {
            const fresh = await fetchTicket();
            current.emit(CLIENT_EVENTS.authRefresh, fresh.ticket);
          } catch {
            // Signed out / deactivated: the server will drop the connection; retries will fail.
          }
        }, RENEW_EVERY_MS);
      });

      const lost = () => {
        if (socket !== current) return;
        dropSocket();
        setStatus("offline");
        setOnline(new Set());
        scheduleRetry();
      };
      current.on("disconnect", (reason) => {
        if (reason === "io server disconnect") window.dispatchEvent(new Event("crm:session-check"));
        lost();
      });
      current.on("connect_error", lost);

      current.on(REALTIME_EVENTS.presenceSnapshot, (data: PresenceSnapshotEvent) => {
        setOnline(new Set(Array.isArray(data?.userIds) ? data.userIds : []));
      });
      current.on(REALTIME_EVENTS.presence, (data: PresenceEvent) => {
        if (typeof data?.userId !== "string") return;
        setOnline((previous) => {
          if (previous.has(data.userId) === data.online) return previous;
          const next = new Set(previous);
          if (data.online) next.add(data.userId);
          else next.delete(data.userId);
          return next;
        });
      });
      for (const event of [REALTIME_EVENTS.chatMessage, REALTIME_EVENTS.chatUpdated, REALTIME_EVENTS.chatRead, REALTIME_EVENTS.chatAccess]) {
        current.on(event, (data: unknown) => emitLocal(event, data));
      }
    }

    // Back on the tab / network: try at once instead of waiting for the backoff.
    const wakeUp = () => {
      if (document.visibilityState === "visible" && !socket && !stopped) {
        clearTimeout(retryTimer);
        void connect();
      }
    };
    document.addEventListener("visibilitychange", wakeUp);
    window.addEventListener("online", wakeUp);

    void connect();
    return () => {
      stopped = true;
      clearTimers();
      dropSocket();
      document.removeEventListener("visibilitychange", wakeUp);
      window.removeEventListener("online", wakeUp);
    };
  }, [allowed, emitLocal]);

  const subscribe = React.useCallback((event: string, listener: Listener) => {
    const set = listeners.current.get(event) ?? new Set<Listener>();
    set.add(listener);
    listeners.current.set(event, set);
    return () => {
      set.delete(listener);
    };
  }, []);

  const value = React.useMemo<RealtimeContextValue>(
    () => ({ status: allowed ? status : "disabled", subscribe }),
    [allowed, status, subscribe],
  );
  return <RealtimeContext.Provider value={value}><PresenceContext.Provider value={allowed && status === "connected" ? online : emptyOnline}>{children}</PresenceContext.Provider></RealtimeContext.Provider>;
}

function useRealtime() {
  const context = React.useContext(RealtimeContext);
  if (!context) throw new Error("useRealtime must be used inside RealtimeProvider.");
  return context;
}

export function useRealtimeStatus(): RealtimeStatus {
  return useRealtime().status;
}

export function useIsOnline(userId: string | null | undefined): boolean {
  const online = React.useContext(PresenceContext);
  return Boolean(userId && online.has(userId));
}

/** Run `handler` for a real-time event (always the latest handler; no re-subscribing each render). */
export function useRealtimeEvent<T>(event: RealtimeEvent | "reconnected", handler: (data: T) => void) {
  const { subscribe } = useRealtime();
  const latest = React.useRef(handler);
  React.useEffect(() => {
    latest.current = handler;
  });
  React.useEffect(() => subscribe(event, (data) => latest.current(data as T)), [event, subscribe]);
}
