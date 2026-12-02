"use client";

import { format } from "date-fns";
import { ArrowLeftRight, ArrowRight, Building2, Calendar, Fingerprint, Globe, Info, Link2, Monitor, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";

import { CopyButton } from "@/components/resuable-components/copy-button";
import { cn } from "@/lib/utils";

import { activitySource, describeActivity, otherDetails, personHandle, roleLabel, words, type ActivityLabels, type ChangeRow } from "../describe";
import type { ActivityItem } from "../schemas";

/** Expanded row: who/when/where on the left, Before → After (or other details) on the right. */
export function ActivityDetails({ item, labels, changes }: { item: ActivityItem; labels: ActivityLabels; changes: ChangeRow[] }) {
  const source = activitySource(item.metadata, Boolean(item.actor));
  const extra = otherDetails(item.metadata, labels);
  const actorName = item.actor ? personHandle(item.actor) : item.action === "LOGIN_FAILED" ? "Someone" : "System";

  return (
    <div className="space-y-3">
      <p className="text-sm">
        <span className="font-semibold">{actorName}</span> {describeActivity(item.action, item.metadata, item.target)}
      </p>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel icon={Info} title="Change details">
          <dl className="space-y-2 text-sm">
            <Line icon={UserRound} label="Actor">
              {item.actor ? (
                <>
                  {personHandle(item.actor)} <span className="text-muted-foreground">· {item.actor.name}</span>
                </>
              ) : (
                actorName
              )}
            </Line>
            {item.actor && item.actor.roles.length > 0 && (
              <Line icon={ShieldCheck} label="Role">
                {item.actor.roles.map(roleLabel).join(", ")}
              </Line>
            )}
            <Line icon={Calendar} label="Time">
              {format(new Date(item.createdAt), "d MMM yyyy, h:mm:ss a")}
            </Line>
            <Line icon={Monitor} label="Source">
              {source.label}
              {source.detail && <span className="text-muted-foreground"> · {source.detail}</span>}
            </Line>
            {source.ip && (
              <Line icon={Globe} label="IP address">
                <span className="font-mono text-xs">{source.ip}</span>
              </Line>
            )}
            <Line icon={Building2} label="Branch">
              {item.branchName ?? <span className="text-muted-foreground">All branches / not recorded</span>}
            </Line>
            <Line icon={Link2} label="Record">
              {item.target ?? "—"} <span className="text-muted-foreground">({words(item.entityType.replace(/([a-z])([A-Z])/g, "$1_$2"))})</span>
            </Line>
            <Line icon={Fingerprint} label="Event ID">
              <span className="inline-flex items-center gap-1">
                <span className="font-mono text-xs">{item.id}</span>
                <CopyButton value={item.id} label="Copy event ID" />
              </span>
            </Line>
          </dl>
        </Panel>

        {changes.length > 0 ? (
          <Panel icon={ArrowLeftRight} title="Before & After">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="pb-2 pr-3 font-medium">Field</th>
                    <th className="pb-2 pr-3 font-medium">Before</th>
                    <th className="w-6 pb-2" />
                    <th className="pb-2 font-medium">After</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {changes.map((row, index) => (
                    <tr key={`${row.field}-${index}`}>
                      <td className="py-2 pr-3 align-top text-muted-foreground">{row.field}</td>
                      <td className="py-2 pr-3 align-top">
                        <Value text={row.from} tone="before" />
                      </td>
                      <td className="py-2 align-top text-muted-foreground">
                        <ArrowRight className="mt-0.5 size-3.5" />
                      </td>
                      <td className="py-2 align-top">
                        <Value text={row.to} tone="after" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {extra.length > 0 && <ExtraList lines={extra} className="mt-3 border-t pt-3" />}
          </Panel>
        ) : (
          <Panel icon={Info} title="Details">
            {extra.length > 0 ? <ExtraList lines={extra} /> : <p className="text-sm text-muted-foreground">No other details were recorded for this action.</p>}
          </Panel>
        )}
      </div>
    </div>
  );
}

function Panel({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-4">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 text-muted-foreground" />
        {title}
      </h3>
      {children}
    </section>
  );
}

function Line({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-start gap-2">
      <dt className="flex items-center gap-2 text-muted-foreground">
        <Icon className="size-3.5 shrink-0" />
        {label}
      </dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function Value({ text, tone }: { text: string; tone: "before" | "after" }) {
  if (text === "—") return <span className="text-muted-foreground">—</span>;
  return (
    <span
      className={cn(
        "inline-block max-w-full break-words rounded-md px-2 py-0.5 text-xs font-medium",
        tone === "before" ? "bg-muted text-foreground" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      )}
    >
      {text}
    </span>
  );
}

function ExtraList({ lines, className }: { lines: [string, string][]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]", className)}>
      {lines.map(([key, value]) => (
        <div key={key} className="contents">
          <dt className="text-muted-foreground">{key}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
