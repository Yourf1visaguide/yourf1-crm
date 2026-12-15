"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MessageCircle } from "lucide-react";

import { cn } from "@/lib/utils";

import { useInboxRealtimeSync } from "../api/use-conversations";
import { ConversationList } from "./conversation-list";
import { ConversationThread } from "./conversation-thread";

/**
 * WhatsApp inbox: list on the left, chat on the right (one at a time on phones).
 * The open conversation lives in the URL (?c=<id>) so back/refresh and shared links work.
 */
export function InboxPage() {
  useInboxRealtimeSync();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selectedId = searchParams.get("c");

  function select(id: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    if (id) params.set("c", id);
    else params.delete("c");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return (
    <div className="flex h-[calc(100dvh-10rem)] min-h-130 overflow-hidden rounded-xl border bg-card">
      <aside className={cn("w-full flex-col border-r md:flex md:w-80 lg:w-96", selectedId ? "hidden" : "flex")}>
        <div className="border-b px-4 py-3">
          <h1 className="text-base font-semibold">Inbox</h1>
          <p className="text-xs text-muted-foreground">WhatsApp and Facebook / Instagram forms</p>
        </div>
        <ConversationList selectedId={selectedId} onSelect={(id) => select(id)} />
      </aside>

      <section className={cn("min-w-0 flex-1 flex-col", selectedId ? "flex" : "hidden md:flex")}>
        {selectedId ? (
          // key: a different conversation starts with a clean state (reply target, scroll).
          <ConversationThread key={selectedId} conversationId={selectedId} onBack={() => select(null)} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            <MessageCircle className="size-8" />
            Select a conversation
          </div>
        )}
      </section>
    </div>
  );
}
