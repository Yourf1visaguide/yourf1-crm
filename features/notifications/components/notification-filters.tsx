"use client";

import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { NOTIFICATION_CATEGORY_LABEL, type NotificationCategoryKey } from "@/lib/notifications/catalogue";
import { cn } from "@/lib/utils";

import type { NotificationListResponse, NotificationState } from "../types";

const CATEGORIES = Object.keys(NOTIFICATION_CATEGORY_LABEL) as NotificationCategoryKey[];
const STATE_LABEL: Record<NotificationState, string> = { all: "All", unread: "Unread", read: "Read", archived: "Archived" };

function stateCount(state: NotificationState, counts?: NotificationListResponse["counts"]) {
  if (!counts) return null;
  return { all: counts.total, unread: counts.unread, read: counts.read, archived: counts.archived }[state];
}

/** State tabs: "pills" (bell) or "underline" (page), each with its count. */
export function NotificationStateTabs({
  state,
  onStateChange,
  states,
  counts,
  look = "pills",
}: {
  state: NotificationState;
  onStateChange: (state: NotificationState) => void;
  states: NotificationState[];
  counts?: NotificationListResponse["counts"];
  look?: "pills" | "underline";
}) {
  return (
    <div className={cn("flex flex-wrap", look === "underline" ? "gap-6 border-b" : "gap-1")} role="tablist" aria-label="Notification state">
      {states.map((item) => {
        const count = stateCount(item, counts);
        const active = state === item;
        return (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onStateChange(item)}
            className={cn(
              "inline-flex items-center gap-1.5 text-sm transition-colors",
              look === "underline"
                ? cn("-mb-px border-b-2 pb-2.5", active ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground")
                : cn("rounded-full px-3 py-1", active ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"),
            )}
          >
            {STATE_LABEL[item]}
            {count !== null && count !== undefined && (
              <span className={cn("rounded-full px-1.5 text-xs", active ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function NotificationSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={value} onChange={(event) => onChange(event.target.value)} placeholder="Search notifications..." className="pl-8" aria-label="Search notifications" />
    </div>
  );
}

export function NotificationCategoryChips({
  category,
  onCategoryChange,
}: {
  category: NotificationCategoryKey | null;
  onCategoryChange: (category: NotificationCategoryKey | null) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Filter by category">
      {[null, ...CATEGORIES].map((item) => (
        <button
          key={item ?? "all"}
          type="button"
          onClick={() => onCategoryChange(item)}
          aria-pressed={category === item}
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors",
            category === item ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground hover:text-foreground",
          )}
        >
          {item ? NOTIFICATION_CATEGORY_LABEL[item] : "All"}
        </button>
      ))}
    </div>
  );
}
