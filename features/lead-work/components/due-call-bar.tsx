"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PhoneCall } from "lucide-react";

import { isDueNow, useMyCallTasks } from "../api/use-call-tasks";
import { CallTaskRow } from "./call-task-row";
import { LeadActionDialogs, type ActionRequest } from "./lead-action-dialogs";

const SHOW = 3;

/** Re-checks the clock every 15 s, so a call appears at its time without waiting for a refetch. */
export function useNow(intervalMs = 15_000) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

/**
 * Shown on every page while the telecaller has a call due. It cannot be closed: it goes away only
 * when the call is logged (or for a short, limited snooze). Telecalling has its own "Due now" list.
 */
export function DueCallBar() {
  const pathname = usePathname();
  const { data } = useMyCallTasks();
  const now = useNow();
  const [request, setRequest] = React.useState<ActionRequest | null>(null);

  const due = (data?.tasks ?? []).filter((task) => isDueNow(task, now));
  const onTelecalling = pathname === "/telecalling" || pathname.startsWith("/telecalling/");

  return (
    <>
      {due.length > 0 && !onTelecalling && (
        <section
          aria-live="polite"
          aria-label="Calls due"
          className="mb-6 overflow-hidden rounded-2xl border border-primary/25 bg-card shadow-sm"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border/60 bg-primary/6 px-5 py-2.5">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <PhoneCall className="size-4 text-primary" />
              {due.length === 1 ? "Call due now" : `${due.length} calls due`}
            </p>
            {due.length > SHOW && (
              <Link href="/telecalling" className="text-xs font-medium text-primary hover:underline underline-offset-4">
                See all {due.length}
              </Link>
            )}
          </div>
          <div className="divide-y divide-border/60 px-5">
            {due.slice(0, SHOW).map((task) => (
              <CallTaskRow key={task.id} task={task} now={now} onAction={setRequest} />
            ))}
          </div>
        </section>
      )}
      <LeadActionDialogs request={request} onClose={() => setRequest(null)} />
    </>
  );
}
