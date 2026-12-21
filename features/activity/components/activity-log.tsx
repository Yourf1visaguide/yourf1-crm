"use client";

import * as React from "react";
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ClipboardCheck,
  FileText,
  History,
  KeyRound,
  Layers,
  MessageCircle,
  ShieldCheck,
  UserPlus,
  Users,
  X,
  XCircle,
  type LucideIcon,
  GraduationCap,
} from "lucide-react";

import { InitialsAvatar } from "@/components/resuable-components/initials-avatar";
import { StatCard } from "@/components/resuable-components/stat-card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useBranchContext } from "@/providers/branch-provider";

import { dayHeading, groupByDay, officeTime } from "../days";
import { useActivity, useActivityActors, useActivitySummary, type ActivityFilters } from "../api/use-activity";
import {
  ACTIVITY_GROUP_LABEL,
  activityGroup,
  activitySeverity,
  activitySource,
  activityTitle,
  changeRows,
  describeActivity,
  personHandle,
  otherDetails,
  roleLabel,
  SEVERITY_LABEL,
  type ActivityGroup,
  type ActivityLabels,
  type ActivitySeverity,
} from "../describe";
import type { ActivityItem } from "../schemas";
import { ActivityDetails } from "./activity-details";

const GROUP_STYLE: Record<ActivityGroup, { icon: LucideIcon; tile: string }> = {
  LEADS: { icon: UserPlus, tile: "bg-blue-500/10 text-blue-600 dark:text-blue-400" },
  APPLICATIONS: { icon: FileText, tile: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  TEACHING: { icon: GraduationCap, tile: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400" },
  PEOPLE: { icon: Users, tile: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
  SIGN_IN: { icon: KeyRound, tile: "bg-slate-500/10 text-slate-600 dark:text-slate-300" },
  MESSAGES: { icon: MessageCircle, tile: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  SETTINGS: { icon: Building2, tile: "bg-slate-500/10 text-slate-600 dark:text-slate-300" },
  OFFICE: { icon: ClipboardCheck, tile: "bg-teal-500/10 text-teal-600 dark:text-teal-400" },
};
const FALLBACK_STYLE = { icon: History, tile: "bg-muted text-muted-foreground" };

const SEVERITY_STYLE: Record<ActivitySeverity, string> = {
  normal: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
  sensitive: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  failed: "bg-red-500/10 text-red-700 dark:text-red-300",
};

const GROUPS = Object.keys(ACTIVITY_GROUP_LABEL) as ActivityGroup[];
const ALL = "__all__";

// Table columns (wide screens). The Branch column only shows in "All branches".
const COLUMNS_WITH_BRANCH =
  "xl:grid-cols-[8.5rem_minmax(10rem,1fr)_minmax(9rem,1fr)_minmax(12rem,1.4fr)_8rem_9.5rem_6rem_2rem]";
const COLUMNS = "xl:grid-cols-[8.5rem_minmax(10rem,1fr)_minmax(9rem,1fr)_minmax(12rem,1.5fr)_9.5rem_6rem_2rem]";

/**
 * Activity (audit log): admin only. Dates come from the header date filter, the branch from the
 * header branch selector ("All branches" by default for admins, remembered per browser).
 * The list has one heading per day (office time).
 */
export function ActivityLog({ from, to }: { from: string; to: string }) {
  const { selectedBranch, selectedBranchId } = useBranchContext();
  const allBranches = selectedBranchId === "all";
  const [actorId, setActorId] = React.useState<string | null>(null);
  const [group, setGroup] = React.useState<ActivityGroup | null>(null);
  const [severity, setSeverity] = React.useState<ActivityFilters["severity"]>(null);

  const actors = useActivityActors();
  const summary = useActivitySummary({ from, to, actorId, group });
  const activity = useActivity({ from, to, actorId, group, severity });
  const pages = activity.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);
  const labels: ActivityLabels = Object.assign({}, ...pages.map((page) => page.labels));

  const actorOptions = [
    { value: ALL, label: "Everyone" },
    ...(actors.data ?? []).map((user) => ({ value: user.id, label: personHandle(user), name: user.name })),
  ];
  const groupOptions = [{ value: ALL, label: "All activity" }, ...GROUPS.map((key) => ({ value: key, label: ACTIVITY_GROUP_LABEL[key] }))];
  const toggleSeverity = (value: Exclude<ActivitySeverity, "normal">) => setSeverity((current) => (current === value ? null : value));
  const stats = summary.data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <ShieldCheck className="size-6" />
        </span>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
          <p className="text-sm text-muted-foreground">
            A record of who did what, and when, in {allBranches ? "all branches" : (selectedBranch?.name ?? "this branch")}.
          </p>
        </div>
      </div>

      {/* Numbers (the last two also filter the list) */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Layers}
          label="Events"
          tone="primary"
          value={stats?.events}
          hint={stats && <Trend current={stats.events} previous={stats.previousEvents} />}
          onClick={() => setSeverity(null)}
          active={severity === null}
        />
        <StatCard icon={Users} label="Active people" tone="info" value={stats?.people} />
        <StatCard
          icon={AlertTriangle}
          label="Sensitive changes"
          tone="warning"
          value={stats?.sensitive}
          onClick={() => toggleSeverity("sensitive")}
          active={severity === "sensitive"}
        />
        <StatCard
          icon={XCircle}
          label="Failed actions"
          tone="danger"
          value={stats?.failed}
          onClick={() => toggleSeverity("failed")}
          active={severity === "failed"}
        />
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-h-8">
          {severity && (
            <span className="inline-flex items-center gap-1 rounded-full border bg-card py-1 pl-3 pr-1 text-sm">
              Showing {severity === "sensitive" ? "sensitive changes" : "failed actions"}
              <button
                type="button"
                onClick={() => setSeverity(null)}
                aria-label="Show all"
                className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select items={actorOptions} value={actorId ?? ALL} onValueChange={(value) => setActorId(!value || value === ALL ? null : value)}>
            <SelectTrigger className="w-full sm:w-52" aria-label="Person">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {actorOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                  {"name" in option && <span className="ml-1 text-xs text-muted-foreground">{option.name}</span>}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select items={groupOptions} value={group ?? ALL} onValueChange={(value) => setGroup(!value || value === ALL ? null : (value as ActivityGroup))}>
            <SelectTrigger className="w-full sm:w-52" aria-label="Type of activity">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {groupOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* List */}
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <div
          className={cn(
            "hidden gap-4 border-b bg-muted/50 px-4 py-3 text-xs font-medium uppercase tracking-wide text-muted-foreground xl:grid",
            allBranches ? COLUMNS_WITH_BRANCH : COLUMNS,
          )}
        >
          <span>Time</span>
          <span>User</span>
          <span>Action</span>
          <span>Module / record</span>
          {allBranches && <span>Branch</span>}
          <span>IP / source</span>
          <span>Severity</span>
          <span className="sr-only">Details</span>
        </div>

        {activity.isPending ? (
          <LoadingRows />
        ) : activity.isError ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center text-sm">
            <p className="font-medium">Unable to load activity.</p>
            <p className="text-muted-foreground">{activity.error.message}</p>
            <Button variant="outline" size="sm" onClick={() => activity.refetch()}>
              Try again
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-12 text-center text-sm text-muted-foreground">
            <History className="size-6" />
            No activity for these dates and filters.
          </div>
        ) : (
          <div className="divide-y">
            {groupByDay(items).map(({ day, items: dayItems }) => (
              <section key={day} aria-label={dayHeading(day)} className="divide-y">
                <h2 className="bg-muted/50 px-4 py-2 text-sm font-semibold">{dayHeading(day)}</h2>
                {dayItems.map((item) => (
                  <ActivityRow key={item.id} item={item} labels={labels} showBranch={allBranches} />
                ))}
              </section>
            ))}
          </div>
        )}
      </div>

      {activity.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="ghost" className="text-primary" onClick={() => activity.fetchNextPage()} disabled={activity.isFetchingNextPage}>
            {activity.isFetchingNextPage ? "Loading..." : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}

function Trend({ current, previous }: { current: number; previous: number }) {
  if (previous === 0) return <span className="text-muted-foreground">No events in the previous period</span>;
  const change = Math.round(((current - previous) / previous) * 100);
  return (
    <span className="text-muted-foreground">
      {change > 0 ? "+" : ""}
      {change}% vs previous period
    </span>
  );
}

function SeverityBadge({ severity }: { severity: ActivitySeverity }) {
  return <span className={cn("inline-flex rounded-md px-2 py-0.5 text-xs font-medium", SEVERITY_STYLE[severity])}>{SEVERITY_LABEL[severity]}</span>;
}

function ActivityRow({ item, labels, showBranch }: { item: ActivityItem; labels: ActivityLabels; showBranch: boolean }) {
  const [open, setOpen] = React.useState(false);
  const group = activityGroup(item.action);
  const style = group ? GROUP_STYLE[group] : FALLBACK_STYLE;
  const GroupIcon = style.icon;
  const severity = activitySeverity(item.action);
  const changes = changeRows(item.action, item.metadata, labels);
  const firstDetail = otherDetails(item.metadata, labels)[0];
  // One short line under the record: the first change, else the first detail.
  const recordLine = changes[0] ? `${changes[0].from} → ${changes[0].to}` : firstDetail ? `${firstDetail[0]}: ${firstDetail[1]}` : null;
  const source = activitySource(item.metadata, Boolean(item.actor));
  const failed = severity === "failed";
  const handle = item.actor ? personHandle(item.actor) : failed ? "Someone" : "System";
  const roles = item.actor?.roles.map(roleLabel).join(", ");
  const detailsId = `activity-details-${item.id}`;

  return (
    <div className={cn(open && "bg-muted/30", failed && "bg-red-500/3")}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={detailsId}
        className={cn(
          "grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 py-3 text-left text-sm hover:bg-muted/40 xl:items-center xl:gap-4",
          showBranch ? COLUMNS_WITH_BRANCH : COLUMNS,
        )}
      >
        {/* Time */}
        <span className="order-3 col-span-2 text-xs text-muted-foreground xl:order-none xl:col-span-1 xl:text-sm xl:text-foreground">
          {officeTime(item.createdAt)}
          <span className="xl:hidden">
            {showBranch && item.branchName && ` · ${item.branchName}`} · {source.label}
          </span>
        </span>

        {/* User */}
        <span className="order-1 flex min-w-0 items-center gap-2.5 xl:order-none">
          <InitialsAvatar text={handle} size="sm" className="xl:size-8" />
          <span className="min-w-0">
            <span className="block truncate font-medium" title={item.actor ? `${item.actor.name} · ${item.actor.email}` : undefined}>
              {handle}
            </span>
            {roles && <span className="block truncate text-xs text-muted-foreground">{roles}</span>}
          </span>
        </span>

        {/* Action */}
        <span className="order-2 col-span-2 min-w-0 xl:order-none xl:col-span-1">
          <span className={cn("block font-medium", failed && "text-red-700 dark:text-red-300")}>{activityTitle(item.action)}</span>
          <span className="block truncate text-xs text-muted-foreground xl:hidden">{describeActivity(item.action, item.metadata, item.target)}</span>
        </span>

        {/* Module / record */}
        <span className="hidden min-w-0 items-center gap-2.5 xl:flex">
          <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", style.tile)}>
            <GroupIcon className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate">
              <span className="font-medium">{group ? ACTIVITY_GROUP_LABEL[group] : "Other"}</span>
              {item.target && <span className="text-muted-foreground"> / {item.target}</span>}
            </span>
            {recordLine && <span className="block truncate text-xs text-muted-foreground">{recordLine}</span>}
          </span>
        </span>

        {/* Branch */}
        {showBranch && <span className="hidden truncate xl:block">{item.branchName ?? <span className="text-muted-foreground">—</span>}</span>}

        {/* IP / source */}
        <span className="hidden min-w-0 xl:block">
          <span className="block truncate font-mono text-xs">{source.ip ?? "—"}</span>
          <span className="block truncate text-xs text-muted-foreground">{source.detail ?? source.label}</span>
        </span>

        {/* Severity */}
        <span className="order-1 justify-self-end xl:order-none xl:justify-self-start">
          <SeverityBadge severity={severity} />
        </span>

        <ChevronDown className={cn("hidden size-4 text-muted-foreground transition-transform xl:block", open && "rotate-180")} />
      </button>

      {open && (
        <div id={detailsId} className="px-4 pb-4">
          <ActivityDetails item={item} labels={labels} changes={changes} />
        </div>
      )}
    </div>
  );
}

function LoadingRows() {
  return (
    <div className="divide-y">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex items-center gap-4 px-4 py-4">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-5 w-16" />
        </div>
      ))}
    </div>
  );
}
