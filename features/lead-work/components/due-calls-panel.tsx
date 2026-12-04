"use client";

import * as React from "react";

import { isDueNow, useMyCallTasks } from "../api/use-call-tasks";
import { CallTaskRow } from "./call-task-row";
import { useNow } from "./due-call-bar";
import { LeadActionDialogs, type ActionRequest } from "./lead-action-dialogs";

/**
 * Top of Telecalling: calls due now (oldest first), then the ones coming up in the next 24 hours.
 * Hidden when there is nothing to call.
 */
export function DueCallsPanel() {
  const { data } = useMyCallTasks();
  const now = useNow();
  const [request, setRequest] = React.useState<ActionRequest | null>(null);

  const tasks = data?.tasks ?? [];
  if (!data || tasks.length === 0) return null;
  const due = tasks.filter((task) => isDueNow(task, now));
  const later = tasks.filter((task) => !isDueNow(task, now));

  return (
    <section className="mb-6 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm" aria-label="My calls">
      {due.length > 0 && (
        <div className="border-b border-border/60">
          <p className="bg-primary/6 px-5 py-2.5 text-sm font-semibold">Due now · {due.length}</p>
          <div className="divide-y divide-border/60 px-5">
            {due.map((task) => (
              <CallTaskRow key={task.id} task={task} now={now} onAction={setRequest} />
            ))}
          </div>
        </div>
      )}
      {later.length > 0 && (
        <div>
          <p className="px-5 pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">Coming up · next 24 hours</p>
          <div className="divide-y divide-border/60 px-5">
            {later.map((task) => (
              <CallTaskRow key={task.id} task={task} now={now} onAction={setRequest} />
            ))}
          </div>
        </div>
      )}
      <LeadActionDialogs request={request} onClose={() => setRequest(null)} />
    </section>
  );
}
