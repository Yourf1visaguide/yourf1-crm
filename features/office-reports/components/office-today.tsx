"use client";

import * as React from "react";
import { format } from "date-fns";
import { AlertTriangle, CheckCircle2, CircleDashed, Moon, Sun, Wrench } from "lucide-react";

import { FormDialog } from "@/components/resuable-components/form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { usePermission } from "@/hooks/use-permission";
import { useBranchWriteGuard } from "@/hooks/use-branch-write-guard";
import { useCurrentUser } from "@/hooks/use-current-user";
import { cn } from "@/lib/utils";

import { useFixedOfficeIssues, useOfficeIssues, useOfficeToday, useResolveOfficeIssue } from "../api/use-office-today";
import { SESSION_LABEL, type OfficeReport, type OfficeReportSessionKey } from "../schemas/office-reports-schema";
import { useOfficeReportSheet } from "../store/use-office-report-sheet";
import type { OfficeIssueItem } from "../types";

/**
 * Top of Office reports: today's morning / evening report of my office (submit, or correct the
 * same day) and the open problems (the number in the sidebar). Reception does the reports; Admin
 * can see, add and resolve. Nobody deletes a report.
 */
export function OfficeToday() {
  const canCreate = usePermission("OFFICE_REPORT_CREATE");
  return (
    <div className="mb-6 grid gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
      {canCreate && <TodayCard />}
      <OpenIssues className={canCreate ? "" : "lg:col-span-2"} />
    </div>
  );
}

function TodayCard() {
  const today = useOfficeToday();
  const onOpen = useOfficeReportSheet((state) => state.onOpen);
  const { guard } = useBranchWriteGuard();
  const { data: currentUser } = useCurrentUser();
  const canUpdate = usePermission("OFFICE_REPORT_UPDATE");

  const open = (session: OfficeReportSessionKey, editReport?: OfficeReport) =>
    guard(() => onOpen("new", undefined, { session, editReport }), currentUser?.branchId);

  return (
    <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Today{today.data?.branchName ? ` · ${today.data.branchName}` : ""}</p>
      <p className="mt-1 text-lg font-semibold tracking-tight">
        {today.data ? (today.data.due ? `${SESSION_LABEL[today.data.due]} report due` : "Both reports submitted") : "Office reports"}
      </p>

      {today.isPending ? (
        <div className="mt-4 h-24 animate-pulse rounded-xl bg-muted/50" />
      ) : today.isError ? (
        <p className="mt-3 text-sm text-muted-foreground">{today.error.message}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {(["MORNING", "EVENING"] as const).map((session) => {
            const report = session === "MORNING" ? today.data.morning : today.data.evening;
            const Icon = session === "MORNING" ? Sun : Moon;
            const isDue = today.data.due === session;
            const locked = session === "EVENING" && !today.data.morning;
            return (
              <li key={session} className="flex items-center justify-between gap-3 rounded-xl border border-border/70 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-medium">
                      {SESSION_LABEL[session]}
                      {report ? <CheckCircle2 className="size-3.5 text-emerald-600" /> : <CircleDashed className="size-3.5 text-muted-foreground" />}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {report
                        ? `${report.createdBy.name} · ${format(new Date(report.createdAt), "h:mm a")}${report.editedAt ? " · corrected" : ""}`
                        : locked
                          ? "After the morning report"
                          : "Not submitted"}
                    </p>
                  </div>
                </div>
                {report ? (
                  canUpdate && (
                    <Button size="sm" variant="ghost" onClick={() => open(session, report)}>
                      Correct
                    </Button>
                  )
                ) : (
                  <Button size="sm" variant={isDue ? "default" : "outline"} disabled={locked} onClick={() => open(session)}>
                    Submit
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function OpenIssues({ className }: { className?: string }) {
  const [tab, setTab] = React.useState<"open" | "fixed">("open");
  const issues = useOfficeIssues();
  const canResolve = usePermission("OFFICE_REPORT_UPDATE");
  const [resolving, setResolving] = React.useState<OfficeIssueItem | null>(null);
  const items = issues.data ?? [];

  return (
    <section className={cn("rounded-2xl border border-border/80 bg-card shadow-sm", className)}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-4">
        <div>
          <p className="text-sm font-semibold">Office issues</p>
          <p className="text-xs text-muted-foreground">
            {tab === "open" ? "Not fixed yet: they carry into every next report." : "Fixed in the last 30 days, with how they were fixed."}
          </p>
        </div>
        <div className="flex rounded-lg border border-border/80 p-0.5 text-xs" role="tablist" aria-label="Issue list">
          {(["open", "fixed"] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn("rounded-md px-2.5 py-1 font-medium", tab === key ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
            >
              {key === "open" ? `Open${items.length ? ` · ${items.length}` : ""}` : "Fixed"}
            </button>
          ))}
        </div>
      </header>

      {tab === "fixed" ? (
        <FixedIssues />
      ) : issues.isPending ? (
        <div className="m-5 h-20 animate-pulse rounded-xl bg-muted/50" />
      ) : issues.isError ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">{issues.error.message}</p>
      ) : items.length === 0 ? (
        <p className="flex items-center gap-2 px-5 py-6 text-sm text-muted-foreground">
          <CheckCircle2 className="size-4 text-emerald-600" /> No open issues. Everything reported is fixed.
        </p>
      ) : (
        <ul className="max-h-[340px] divide-y divide-border/60 overflow-y-auto">
          {items.map((issue) => (
            <li key={issue.id} className="flex items-start justify-between gap-3 px-5 py-3">
              <div className="flex min-w-0 items-start gap-3">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {issue.label}
                    {issue.followUpRequired && <Badge variant="warning" className="ml-2">Follow-up</Badge>}
                  </p>
                  <p className="text-sm text-muted-foreground">{issue.note}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {issue.branchName ? `${issue.branchName} · ` : ""}since {issue.openedOn.reportDate} ({SESSION_LABEL[issue.openedOn.session].toLowerCase()})
                    {issue.actionTaken ? ` · done so far: ${issue.actionTaken}` : ""}
                  </p>
                </div>
              </div>
              {canResolve && (
                <Button size="sm" variant="outline" onClick={() => setResolving(issue)}>
                  <Wrench className="size-3.5" /> Resolve
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {resolving && <ResolveDialog issue={resolving} onClose={() => setResolving(null)} />}
    </section>
  );
}

function FixedIssues() {
  const fixed = useFixedOfficeIssues(true);
  const items = fixed.data ?? [];

  if (fixed.isPending) return <div className="m-5 h-20 animate-pulse rounded-xl bg-muted/50" />;
  if (fixed.isError) return <p className="px-5 py-6 text-sm text-muted-foreground">{fixed.error.message}</p>;
  if (items.length === 0) return <p className="px-5 py-6 text-sm text-muted-foreground">Nothing fixed in the last 30 days.</p>;

  return (
    <ul className="max-h-[340px] divide-y divide-border/60 overflow-y-auto">
      {items.map((issue) => (
        <li key={issue.id} className="flex items-start gap-3 px-5 py-3">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          <div className="min-w-0">
            <p className="text-sm font-medium">{issue.label}</p>
            <p className="text-sm text-muted-foreground">Problem: {issue.note}</p>
            <p className="text-sm">
              <span className="font-medium">Fixed:</span> {issue.resolvedNote ?? "Marked OK in a report."}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {issue.resolvedBy ? `${issue.resolvedBy} · ` : ""}
              {issue.resolvedAt ? format(new Date(issue.resolvedAt), "d MMM, h:mm a") : ""}
              {issue.branchName ? ` · ${issue.branchName}` : ""} · reported {issue.openedOn.reportDate} ({SESSION_LABEL[issue.openedOn.session].toLowerCase()})
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function ResolveDialog({ issue, onClose }: { issue: OfficeIssueItem; onClose: () => void }) {
  const resolve = useResolveOfficeIssue();
  const [note, setNote] = React.useState("");
  const valid = note.trim().length >= 3;

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Resolve issue"
      description={
        <>
          <span className="font-medium text-foreground">{issue.label}</span>: {issue.note}
        </>
      }
      icon={<Wrench className="size-5" />}
      submitLabel="Mark as fixed"
      pending={resolve.isPending}
      submitDisabled={!valid}
      onSubmit={() => resolve.mutate({ issueId: issue.id, note: note.trim() }, { onSuccess: onClose })}
    >
      <div className="space-y-2">
        <Label htmlFor="issue-resolution">How was it fixed?</Label>
        <Textarea id="issue-resolution" value={note} onChange={(event) => setNote(event.target.value)} rows={3} maxLength={1000} placeholder="e.g. Electrician replaced the AC capacitor" />
      </div>
    </FormDialog>
  );
}
