"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Archive, Bell, CheckCheck, ChevronDown, Info, Layers, Loader2, MailOpen, Settings2, Trash2 } from "lucide-react";

import { StatCard } from "@/components/resuable-components/stat-card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { usePermission } from "@/hooks/use-permission";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { NOTIFICATION_CATEGORY_LABEL, type NotificationCategoryKey } from "@/lib/notifications/catalogue";
import { cn } from "@/lib/utils";

import { useNotificationAction, useNotificationList } from "../api/use-notifications";
import { groupByDay } from "../format";
import type { NotificationItem, NotificationListResponse, NotificationState } from "../types";
import { NotificationCategoryChips, NotificationSearch, NotificationStateTabs } from "./notification-filters";
import { NotificationRow } from "./notification-row";
import { CATEGORY_STYLE } from "./notification-visuals";

const CATEGORIES = Object.keys(NOTIFICATION_CATEGORY_LABEL) as NotificationCategoryKey[];

/** Full notification centre (/notifications). */
export function NotificationCenter() {
  const [state, setState] = React.useState<NotificationState>("all");
  const [category, setCategory] = React.useState<NotificationCategoryKey | null>(null);
  const [searchInput, setSearchInput] = React.useState("");
  const search = useDebouncedValue(searchInput.trim());
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = React.useState<Set<string>>(new Set());
  const action = useNotificationAction();
  const canManageRules = usePermission("NOTIFICATION_RULE_MANAGE");

  // A new filter is a new list: forget the selection (render-time reset, no effect).
  const filterKey = `${state}|${category}|${search}`;
  const [previousKey, setPreviousKey] = React.useState(filterKey);
  if (filterKey !== previousKey) {
    setPreviousKey(filterKey);
    setSelected(new Set());
  }

  const list = useNotificationList({ state, category, search });
  const priority = useNotificationList({ state: "unread", category: null, search: "", priorityOnly: true, limit: 10 }, state !== "archived");
  const firstPage = list.data?.pages[0];
  const counts = firstPage?.counts;
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const priorityItems = state === "archived" ? [] : (priority.data?.pages[0]?.items ?? []);
  const priorityIds = new Set(priorityItems.map((item) => item.id));
  // Priority items are shown once, on top; the day groups list the rest.
  const regular = items.filter((item) => !priorityIds.has(item.id));
  const visibleIds = [...priorityItems, ...regular].map((item) => item.id);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));

  function toggle(id: string, value: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleSection(label: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  }

  function bulk(kind: "read" | "clear" | "delete") {
    action.mutate({ action: kind, ids: [...selected] }, { onSuccess: () => setSelected(new Set()) });
  }

  const sections: { key: string; title: string; items: NotificationItem[]; tone?: "priority" }[] = [
    ...(priorityItems.length > 0 ? [{ key: "priority", title: "Priority", items: priorityItems, tone: "priority" as const }] : []),
    ...groupByDay(regular).map((group) => ({ key: group.label, title: group.label, items: group.items })),
  ];

  return (
    <div className="space-y-6">
      {/* Title */}
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
          {counts && counts.unread > 0 && (
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-sm font-semibold text-primary">{counts.unread} Unread</span>
          )}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Stay on top of leads, applications, payments, approvals and system alerts.</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard icon={Bell} label="Unread" value={counts?.unread} tone="info" />
        <StatCard icon={Layers} label="Total" value={counts?.total} tone="neutral" />
        <StatCard icon={AlertTriangle} label="Priority" value={counts?.priority} tone="danger" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* Main column */}
        <div className="min-w-0 space-y-4">
          <NotificationStateTabs state={state} onStateChange={setState} states={["all", "unread", "read", "archived"]} counts={counts} look="underline" />

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex-1 sm:max-w-sm">
              <NotificationSearch value={searchInput} onChange={setSearchInput} />
            </div>
            {/* Categories: chips on small screens, side panel on large ones. */}
            <div className="lg:hidden">
              <NotificationCategoryChips category={category} onCategoryChange={setCategory} />
            </div>
          </div>

          {/* Bulk bar */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/30 px-3 py-2">
            <Checkbox
              checked={allSelected}
              onCheckedChange={(value) => setSelected(value === true ? new Set(visibleIds) : new Set())}
              aria-label="Select all shown notifications"
              disabled={visibleIds.length === 0}
            />
            <span className="mr-auto text-sm font-medium">{selected.size > 0 ? `${selected.size} selected` : "Select"}</span>
            <Button size="sm" variant="outline" onClick={() => bulk("read")} disabled={selected.size === 0 || action.isPending}>
              <MailOpen className="mr-1.5 size-4" /> Mark as read
            </Button>
            <Button size="sm" variant="outline" onClick={() => bulk("clear")} disabled={selected.size === 0 || action.isPending}>
              <Archive className="mr-1.5 size-4" /> Archive
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-red-500/30 text-red-600 hover:bg-red-500/10 dark:text-red-400"
              onClick={() => bulk("delete")}
              disabled={selected.size === 0 || action.isPending}
            >
              <Trash2 className="mr-1.5 size-4" /> Delete
            </Button>
          </div>

          {list.isPending ? (
            <div className="flex justify-center p-12 text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : sections.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border bg-card p-12 text-center text-sm text-muted-foreground">
              <Bell className="size-6" />
              {state === "unread" ? "You're all caught up." : state === "archived" ? "Nothing archived." : "No notifications."}
            </div>
          ) : (
            sections.map((section) => {
              const isCollapsed = collapsed.has(section.key);
              return (
                <section key={section.key} className="space-y-2">
                  <button
                    type="button"
                    onClick={() => toggleSection(section.key)}
                    aria-expanded={!isCollapsed}
                    className="flex items-center gap-1.5 text-base font-semibold"
                  >
                    <ChevronDown className={cn("size-4 transition-transform", isCollapsed && "-rotate-90")} />
                    {section.title} <span className="text-muted-foreground">({section.items.length})</span>
                  </button>
                  {!isCollapsed && (
                    <div className={cn("divide-y overflow-hidden rounded-xl border bg-card shadow-xs", section.tone === "priority" && "border-red-500/20")}>
                      {section.items.map((item) => (
                        <NotificationRow key={item.id} item={item} selected={selected.has(item.id)} onSelectedChange={(value) => toggle(item.id, value)} />
                      ))}
                    </div>
                  )}
                </section>
              );
            })
          )}

          {list.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="ghost" className="text-primary" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
                {list.isFetchingNextPage ? "Loading..." : "Load more notifications"}
              </Button>
            </div>
          )}
        </div>

        {/* Side panel */}
        <aside className="space-y-4">
          <Panel title="Quick actions">
            <div className="grid grid-cols-2 gap-2">
              <QuickAction
                icon={CheckCheck}
                label="Mark all as read"
                onClick={() => action.mutate({ action: "read", all: true })}
                disabled={!counts?.unread || action.isPending}
              />
              <QuickAction
                icon={Trash2}
                label="Clear notifications"
                danger
                onClick={() => action.mutate({ action: "clear", all: true })}
                disabled={!counts?.total || action.isPending}
              />
              {canManageRules && (
                <Link
                  href="/settings/notifications"
                  className="col-span-2 flex flex-col items-center gap-1.5 rounded-xl border bg-muted/30 px-3 py-3 text-center text-sm transition-colors hover:bg-muted"
                >
                  <Settings2 className="size-5 text-muted-foreground" />
                  Notification preferences
                </Link>
              )}
            </div>
          </Panel>

          <div className="hidden lg:block">
            <Panel title="Categories">
              <CategoryList category={category} onCategoryChange={setCategory} counts={firstPage} />
            </Panel>
          </div>

          <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Info className="size-4 text-blue-600 dark:text-blue-400" /> How it works
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Read status is personal: it doesn&apos;t change anyone else&apos;s.</li>
              <li>Clear moves notifications to Archived.</li>
              <li>Priority notifications need your attention first.</li>
              <li>Read ones are archived automatically after 30 days.</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-xs">
      <p className="mb-3 text-base font-semibold">{title}</p>
      {children}
    </div>
  );
}

function QuickAction({
  icon: Icon,
  label,
  onClick,
  disabled,
  danger,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-center text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        danger ? "border-red-500/20 bg-red-500/5 text-red-600 hover:bg-red-500/10 dark:text-red-400" : "bg-muted/30 hover:bg-muted",
      )}
    >
      <Icon className={cn("size-5", !danger && "text-muted-foreground")} />
      {label}
    </button>
  );
}

function CategoryList({
  category,
  onCategoryChange,
  counts,
}: {
  category: NotificationCategoryKey | null;
  onCategoryChange: (category: NotificationCategoryKey | null) => void;
  counts?: NotificationListResponse;
}) {
  const total = counts?.counts.total;
  const rows: { key: NotificationCategoryKey | null; label: string; icon: React.ElementType; count?: number }[] = [
    { key: null, label: "All categories", icon: Layers, count: total },
    ...CATEGORIES.map((key) => ({ key, label: NOTIFICATION_CATEGORY_LABEL[key], icon: CATEGORY_STYLE[key].icon, count: counts?.byCategory[key] ?? 0 })),
  ];

  return (
    <div className="space-y-1">
      {rows.map((row) => {
        const active = category === row.key;
        const Icon = row.icon;
        return (
          <button
            key={row.key ?? "all"}
            type="button"
            onClick={() => onCategoryChange(row.key)}
            aria-pressed={active}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
              active ? "bg-primary/10 font-semibold text-primary" : "hover:bg-muted",
            )}
          >
            <Icon className="size-4" />
            <span className="flex-1 text-left">{row.label}</span>
            <span className={cn("text-xs", active ? "text-primary" : "text-muted-foreground")}>{row.count ?? "—"}</span>
          </button>
        );
      })}
    </div>
  );
}
