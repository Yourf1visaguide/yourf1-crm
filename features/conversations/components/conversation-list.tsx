"use client";

import * as React from "react";
import { format, isToday, isYesterday } from "date-fns";
import { AlertCircle, Forward, Loader2, MessageCircle, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { useConversationList, type ConversationFilter } from "../api/use-conversations";
import { INBOX_TAG_LABEL, ROUTE_DEPARTMENT_LABEL } from "../routing";
import type { ConversationListItem } from "../types";

const FILTERS: { value: ConversationFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "needs_reply", label: "Needs reply" },
  { value: "routed", label: "Routed" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
];

type Props = {
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function ConversationList({ selectedId, onSelect }: Props) {
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [filter, setFilter] = React.useState<ConversationFilter>("all");

  // Debounce typing so each key press is not a request.
  React.useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const { data, isPending, isError, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useConversationList(search, filter);
  const conversations = data?.pages.flatMap((page) => page.conversations) ?? [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-3 border-b p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search name, number or @username"
            className="pl-8"
            aria-label="Search conversations"
          />
        </div>

        <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Filter conversations">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={filter === item.value}
              onClick={() => setFilter(item.value)}
              className={cn(
                "whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                filter === item.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {isPending ? (
          <div className="flex justify-center p-8 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
            <AlertCircle className="size-5 text-destructive" />
            Unable to load conversations.
            <Button variant="outline" size="sm" onClick={() => refetch()}>Try again</Button>
          </div>
        ) : conversations.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
            <MessageCircle className="size-6" />
            {search || filter !== "all" ? "No conversations match." : "No conversations yet. WhatsApp messages and Facebook forms appear here."}
          </div>
        ) : (
          <ul>
            {conversations.map((conversation) => (
              <li key={conversation.id}>
                <ConversationRow conversation={conversation} selected={conversation.id === selectedId} onSelect={onSelect} />
              </li>
            ))}
          </ul>
        )}

        {hasNextPage && (
          <div className="p-3">
            <Button variant="outline" size="sm" className="w-full" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
              {isFetchingNextPage && <Loader2 className="mr-2 size-4 animate-spin" />}
              Load more
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function ConversationRow({ conversation, selected, onSelect }: { conversation: ConversationListItem; selected: boolean; onSelect: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(conversation.id)}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "flex w-full items-start gap-3 border-b px-3 py-3 text-left transition-colors hover:bg-muted/50",
        selected && "bg-muted",
        conversation.status === "CLOSED" && "opacity-70",
      )}
    >
      <Initials name={conversation.displayName} />

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className={cn("truncate text-sm", conversation.needsReply ? "font-semibold" : "font-medium")}>{conversation.displayName}</p>
          <span className="shrink-0 text-xs text-muted-foreground">{shortTime(conversation.lastMessageAt)}</span>
        </div>

        <div className="mt-0.5 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{conversation.lastMessagePreview ?? conversation.handle}</p>
          {conversation.needsReply && <span className="size-2 shrink-0 rounded-full bg-emerald-500" aria-label="Needs reply" />}
        </div>

        {(conversation.route || conversation.tags.length > 0 || conversation.replyOverdue) && (
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {conversation.replyOverdue && <span className="rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 dark:text-rose-400">Reply overdue</span>}
            {conversation.route && (
              <span className={cn("inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium", conversation.route.answeredAt ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/15 text-amber-800 dark:text-amber-300")}>
                <Forward className="size-2.5" /> {ROUTE_DEPARTMENT_LABEL[conversation.route.department]}{conversation.route.answeredAt ? " · answered" : ""}
              </span>
            )}
            {conversation.tags.map((tag) => (
              <span key={tag} className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{INBOX_TAG_LABEL[tag]}</span>
            ))}
          </div>
        )}

        {(conversation.lead || conversation.assignedTo) && (
          <p className="mt-1 truncate text-[11px] text-muted-foreground">
            {conversation.lead?.leadCode}
            {conversation.lead && conversation.assignedTo && " · "}
            {conversation.assignedTo?.name}
          </p>
        )}
      </div>
    </button>
  );
}

export function Initials({ name, className }: { name: string; className?: string }) {
  const letters = name
    .replace(/^[@+]/, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary", className)} aria-hidden>
      {letters || "?"}
    </span>
  );
}

function shortTime(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (isToday(date)) return format(date, "HH:mm");
  if (isYesterday(date)) return "Yesterday";
  return format(date, "dd MMM");
}
