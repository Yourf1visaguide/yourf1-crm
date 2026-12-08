"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { formatDistanceToNowStrict } from "date-fns";
import { Loader2, MessagesSquare, Search, WifiOff } from "lucide-react";

import { InitialsAvatar } from "@/components/resuable-components/initials-avatar";
import { Input } from "@/components/ui/input";
import { useIsOnline, useRealtimeStatus } from "@/lib/realtime/realtime-provider";
import { cn } from "@/lib/utils";

import { useChatList } from "../api/use-chat";
import type { ChatListItem } from "../schemas";
import { ChatThread } from "./chat-thread";

/**
 * Staff chat: list of colleagues on the left, the conversation on the right.
 * Phone: one pane at a time (list → conversation → back). Desktop/tablet: both side by side.
 * The open conversation is in the URL (?with=<userId>), so links and notifications open it.
 */
export function ChatPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selectedId = params.get("with");
  const list = useChatList();
  const status = useRealtimeStatus();
  const [search, setSearch] = React.useState("");

  const open = (userId: string | null) => router.replace(userId ? `${pathname}?with=${encodeURIComponent(userId)}` : pathname, { scroll: false });

  const items = list.data?.items ?? [];
  const query = search.trim().toLowerCase();
  const shown = query ? items.filter((item) => `${item.name} ${item.handle} ${item.branchName ?? ""}`.toLowerCase().includes(query)) : items;
  const selected = items.find((item) => item.id === selectedId && item.available) ?? null;

  return (
    <div className="mx-auto flex h-[calc(100dvh-7.5rem)] min-h-[28rem] w-full max-w-[1320px] overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
      <aside className={cn("flex w-full min-w-0 flex-col border-r border-border/70 md:w-80 md:shrink-0", selected && "hidden md:flex")}>
        <div className="space-y-3 border-b border-border/70 p-3">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-semibold tracking-tight">Chat</h1>
            {status !== "connected" && status !== "connecting" && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground" title="Messages still arrive, a little later">
                <WifiOff className="size-3.5" /> Not live
              </span>
            )}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search colleagues" className="pl-9" aria-label="Search colleagues" />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.isPending ? (
            <div className="flex justify-center p-8 text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : list.isError ? (
            <p className="p-6 text-center text-sm text-muted-foreground">{list.error.message}</p>
          ) : shown.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">{query ? "Nobody matches." : "No colleagues to chat with yet."}</p>
          ) : (
            <ul>
              {shown.map((item) => (
                <ChatListRow key={item.id} item={item} active={item.id === selectedId} onOpen={() => open(item.id)} />
              ))}
            </ul>
          )}
        </div>
      </aside>

      <section className={cn("min-w-0 flex-1", !selected && "hidden md:block")}>
        {selected && list.data ? (
          <ChatThread key={selected.id} partner={selected} me={list.data.me} myHandle={list.data.myHandle} onBack={() => open(null)} />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-muted-foreground">
            <MessagesSquare className="size-10" strokeWidth={1.25} />
            <p className="text-sm font-medium text-foreground">Choose a colleague to start chatting</p>
            <p className="max-w-xs text-sm">Messages are private between the two of you. Photos and PDFs up to 10 MB.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function ChatListRow({ item, active, onOpen }: { item: ChatListItem; active: boolean; onOpen: () => void }) {
  const online = useIsOnline(item.id);
  return (
    <li>
      <button
        type="button"
        disabled={!item.available}
        onClick={onOpen}
        className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors enabled:hover:bg-muted/60 disabled:opacity-55", active && "bg-muted")}
        aria-current={active ? "true" : undefined}
      >
        <span className="relative shrink-0">
          <InitialsAvatar text={item.name} />
          {item.available && online && <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-card bg-emerald-500" aria-label="Online" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn("truncate text-sm", item.unread > 0 ? "font-semibold" : "font-medium")}>{item.name}</span>
            {item.lastMessageAt && (
              <span className="shrink-0 text-[11px] text-muted-foreground">{formatDistanceToNowStrict(new Date(item.lastMessageAt), { addSuffix: false })}</span>
            )}
          </span>
          <span className="flex items-center justify-between gap-2">
            <span className={cn("truncate text-xs", item.unread > 0 ? "text-foreground" : "text-muted-foreground")}>
              {!item.available ? "Offline · Chat unavailable" : item.preview ? `${item.previewFromMe ? "You: " : ""}${item.preview}` : [item.role?.toLowerCase(), item.branchName].filter(Boolean).join(" · ")}
            </span>
            {item.unread > 0 && (
              <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
                {item.unread > 99 ? "99+" : item.unread}
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}
