"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Lock, UserRound } from "lucide-react";

import { apiFetch } from "@/lib/api-fetch";
import { leadStatusLabel } from "@/features/lead-work/views";

import type { ChatClientCard } from "../schemas";

/**
 * Card under a message that links a client profile. Loaded with the reader's own access:
 * someone who may not open that client sees "Restricted client" and nothing else.
 */
export function ClientLinkCard({ clientId, href }: { clientId: string; href: string }) {
  const card = useQuery({
    queryKey: ["chat", "client-card", clientId],
    queryFn: async () => (await apiFetch<ChatClientCard>(`/api/chat/client-card/${clientId}`)).data,
    staleTime: 5 * 60_000,
    retry: false,
  });

  if (card.isPending) return <div className="mt-2 h-12 w-56 animate-pulse rounded-lg bg-background/40" />;
  if (card.isError || card.data.access === "restricted") {
    return (
      <div className="mt-2 flex w-fit items-center gap-2 rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-xs text-muted-foreground">
        <Lock className="size-3.5" /> Restricted client
      </div>
    );
  }

  const data = card.data;
  return (
    <Link
      href={href.startsWith("/") ? href : `/clients/${data.clientId}`}
      className="mt-2 flex w-fit max-w-full items-center gap-3 rounded-lg border border-border/60 bg-background/80 px-3 py-2 text-foreground transition-colors hover:bg-background"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <UserRound className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{data.name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {[data.clientCode, data.status ? leadStatusLabel(data.status) : null].filter(Boolean).join(" · ")}
        </span>
      </span>
    </Link>
  );
}
