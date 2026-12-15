"use client";

import * as React from "react";
import Link from "next/link";
import { Archive, ArrowRight, Bell, BellOff, CheckCheck, Inbox, Loader2, MoreHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { NotificationCategoryKey } from "@/lib/notifications/catalogue";

import { useNotificationAction, useNotificationList, useNotificationSummary, useNotificationSync } from "../api/use-notifications";
import { groupByDay } from "../format";
import type { NotificationState } from "../types";
import { NotificationCategoryChips, NotificationSearch, NotificationStateTabs } from "./notification-filters";
import { NotificationRow } from "./notification-row";

/** Header bell: unread count, a dot for anything new since last opened, and the dropdown inbox. */
export function NotificationBell() {
  const [open, setOpen] = React.useState(false);
  useNotificationSync();
  const summary = useNotificationSummary();
  const unread = summary.data?.unread ?? 0;
  const latestUnreadId = summary.data?.latestUnreadId ?? null;

  // "New" dot: something arrived after the bell was last opened (first load counts as seen).
  const [seenId, setSeenId] = React.useState<string | null | undefined>(undefined);
  if (seenId === undefined && summary.data) setSeenId(latestUnreadId);
  const hasNew = Boolean(latestUnreadId && seenId !== undefined && latestUnreadId !== seenId);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setSeenId(latestUnreadId);
      }}
    >
      <PopoverTrigger
        render={<Button variant="outline" size="icon-lg" className="relative" />}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-5 text-primary-foreground shadow-sm">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
        {hasNew && <span className="absolute left-1.5 top-1.5 size-2 animate-pulse rounded-full bg-primary ring-2 ring-background" aria-hidden />}
      </PopoverTrigger>

      <PopoverContent align="end" sideOffset={10} className="w-[min(24rem,calc(100vw-1.5rem))] gap-0 overflow-hidden rounded-2xl p-0 shadow-xl">
        {open && <BellPanel onNavigate={() => setOpen(false)} />}
      </PopoverContent>
    </Popover>
  );
}

function BellPanel({ onNavigate }: { onNavigate: () => void }) {
  const [state, setState] = React.useState<NotificationState>("all");
  const [category, setCategory] = React.useState<NotificationCategoryKey | null>(null);
  const [searchInput, setSearchInput] = React.useState("");
  const search = useDebouncedValue(searchInput.trim());
  const action = useNotificationAction();

  // Inbox (all non-archived) is loaded once; "Unread" filters it instantly in the browser.
  const inbox = useNotificationList({ state: "all", category, search, limit: 15 }, state !== "archived");
  const archived = useNotificationList({ state: "archived", category, search, limit: 15 }, state === "archived");
  const source = state === "archived" ? archived : inbox;

  const counts = inbox.data?.pages[0]?.counts;
  const all = source.data?.pages.flatMap((page) => page.items) ?? [];
  const items = state === "unread" ? all.filter((item) => !item.readAt) : all;

  return (
    <div className="flex max-h-[min(38rem,80vh)] flex-col">
      <div className="space-y-3 px-4 pb-3 pt-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-lg font-semibold tracking-tight">Notifications</p>
          {counts && counts.unread > 0 && (
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">{counts.unread} unread</span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <NotificationStateTabs state={state} onStateChange={setState} states={["all", "unread", "archived"]} counts={counts} look="pills" />
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />} aria-label="Notification actions">
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => action.mutate({ action: "read", all: true })} disabled={!counts?.unread}>
                <CheckCheck className="size-4" /> Mark all read
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => action.mutate({ action: "clear", all: true })} disabled={!counts?.total}>
                <Archive className="size-4" /> Clear all (to Archived)
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link href="/notifications" onClick={onNavigate} />}>
                <Inbox className="size-4" /> View all notifications
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <NotificationSearch value={searchInput} onChange={setSearchInput} />
        <NotificationCategoryChips category={category} onCategoryChange={setCategory} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto border-t">
        {source.isPending ? (
          <div className="flex justify-center p-8 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
            <BellOff className="size-6" />
            {state === "unread" ? "You're all caught up." : state === "archived" ? "Nothing archived." : "No notifications yet."}
          </div>
        ) : (
          groupByDay(items).map((group) => (
            <section key={group.label}>
              <div className="sticky top-0 z-10 flex items-center justify-between bg-popover/95 px-4 py-1.5 backdrop-blur">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</h3>
                <span className="text-xs text-muted-foreground">{group.items.length}</span>
              </div>
              <div className="divide-y">
                {group.items.map((item) => (
                  <NotificationRow key={item.id} item={item} variant="compact" onNavigate={onNavigate} />
                ))}
              </div>
            </section>
          ))
        )}

        {source.hasNextPage && (
          <button
            type="button"
            className="w-full border-t py-2.5 text-center text-sm font-medium text-primary hover:bg-muted/40"
            onClick={() => source.fetchNextPage()}
            disabled={source.isFetchingNextPage}
          >
            {source.isFetchingNextPage ? "Loading..." : "Load more"}
          </button>
        )}
      </div>

      <div className="flex items-center justify-between border-t px-4 py-2.5">
        {state !== "archived" && (counts?.total ?? 0) > 0 ? (
          <button
            type="button"
            className="text-sm text-muted-foreground hover:text-foreground"
            onClick={() => action.mutate({ action: "clear", all: true })}
            disabled={action.isPending}
          >
            Clear all
          </button>
        ) : (
          <span />
        )}
        <Link href="/notifications" onClick={onNavigate} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          View all notifications <ArrowRight className="size-4" />
        </Link>
      </div>
    </div>
  );
}
