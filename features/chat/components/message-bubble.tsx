"use client";

import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import { Check, CheckCheck, Clock, Download, FileText, MoreVertical, Pencil, RotateCcw, Trash2 } from "lucide-react";

import { ImagePreviewDialog } from "@/components/resuable-components/image-preview-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { formatBytes } from "@/lib/uploads/upload-purposes";
import { cn } from "@/lib/utils";

import { linkedClientIds, parseMessage } from "../message-text";
import { EDIT_WINDOW_MS, type ChatMessage } from "../schemas";
import { ClientLinkCard } from "./client-link-card";

export type DisplayMessage = ChatMessage & { pending?: "sending" | "failed" };

type Props = {
  message: DisplayMessage;
  mine: boolean;
  seen: boolean;
  myHandle: string | null;
  now: number;
  onEdit: () => void;
  onDelete: () => void;
  onRetry: () => void;
};

export function MessageBubble({ message, mine, seen, myHandle, now, onEdit, onDelete, onRetry }: Props) {
  const [preview, setPreview] = React.useState(false);
  const deleted = Boolean(message.deletedAt);
  const origin = typeof window === "undefined" ? null : window.location.origin;
  const parts = React.useMemo(() => parseMessage(message.body, origin), [message.body, origin]);
  const cards = linkedClientIds(parts);
  const attachment = message.attachment;
  const isImage = attachment?.mimeType.startsWith("image/");
  const canEdit = mine && !deleted && !message.pending && message.body.length > 0 && now - new Date(message.createdAt).getTime() < EDIT_WINDOW_MS;
  const canDelete = mine && !deleted && !message.pending;

  return (
    <div className={cn("group flex items-end gap-1", mine ? "justify-end" : "justify-start")}>
      {(canEdit || canDelete) && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Message actions"
                className="order-first shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 data-[popup-open]:opacity-100"
              />
            }
          >
            <MoreVertical className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-36">
            {canEdit && (
              <DropdownMenuItem onClick={onEdit}>
                <Pencil className="size-4" /> Edit
              </DropdownMenuItem>
            )}
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2 className="size-4" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <div
        className={cn(
          "max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-sm sm:max-w-[70%]",
          mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border border-border/70 bg-card text-foreground",
          message.pending === "failed" && "ring-2 ring-destructive/60",
        )}
      >
        {deleted ? (
          <p className={cn("italic", mine ? "text-primary-foreground/75" : "text-muted-foreground")}>This message was deleted</p>
        ) : (
          <>
            {attachment &&
              (isImage && !message.pending ? (
                <button type="button" onClick={() => setPreview(true)} className="mb-1 block overflow-hidden rounded-lg">
                  {/* Access-checked route: plain <img> (next/image would cache it publicly). */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={attachment.url} alt={attachment.name} loading="lazy" className="max-h-64 w-auto max-w-full object-cover" />
                </button>
              ) : (
                <a
                  href={message.pending ? undefined : attachment.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    "mb-1 flex items-center gap-2 rounded-lg px-2.5 py-2",
                    mine ? "bg-primary-foreground/15" : "bg-muted/60",
                    message.pending && "pointer-events-none opacity-70",
                  )}
                >
                  <FileText className="size-5 shrink-0" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{attachment.name}</span>
                    <span className="block text-xs opacity-75">{formatBytes(attachment.sizeBytes)}</span>
                  </span>
                  {!message.pending && <Download className="ml-auto size-4 shrink-0 opacity-75" />}
                </a>
              ))}

            {message.body && (
              <p className="whitespace-pre-wrap break-words">
                {parts.map((part, index) =>
                  part.type === "text" ? (
                    <React.Fragment key={index}>{part.value}</React.Fragment>
                  ) : part.type === "mention" ? (
                    <span key={index} className={cn("rounded px-0.5 font-medium", part.handle === myHandle ? "bg-amber-400/30" : mine ? "underline" : "text-primary")}>
                      @{part.handle}
                    </span>
                  ) : part.external ? (
                    <a key={index} href={part.href} target="_blank" rel="noopener noreferrer nofollow" className="break-all underline underline-offset-2">
                      {part.label}
                    </a>
                  ) : (
                    <Link key={index} href={part.href.startsWith("/") ? part.href : new URL(part.href).pathname + new URL(part.href).search} className="break-all underline underline-offset-2">
                      {part.label}
                    </Link>
                  ),
                )}
              </p>
            )}
            {cards.map((clientId) => (
              <ClientLinkCard key={clientId} clientId={clientId} href={`/clients/${clientId}`} />
            ))}
          </>
        )}

        <div className={cn("mt-1 flex items-center justify-end gap-1 text-[11px]", mine ? "text-primary-foreground/75" : "text-muted-foreground")}>
          {message.editedAt && !deleted && <span>edited ·</span>}
          <span>{format(new Date(message.createdAt), "h:mm a")}</span>
          {mine &&
            !deleted &&
            (message.pending === "sending" ? (
              <Clock className="size-3" aria-label="Sending" />
            ) : message.pending === "failed" ? null : seen ? (
              <CheckCheck className="size-3.5 text-sky-200" aria-label="Seen" />
            ) : (
              <Check className="size-3.5" aria-label="Sent" />
            ))}
        </div>
        {message.pending === "failed" && (
          <button type="button" onClick={onRetry} className="mt-1 flex items-center gap-1 text-xs font-medium underline">
            <RotateCcw className="size-3" /> Not sent. Tap to retry
          </button>
        )}
      </div>

      {attachment && isImage && !message.pending && (
        <ImagePreviewDialog open={preview} onOpenChange={setPreview} src={attachment.url} title={attachment.name} description={format(new Date(message.createdAt), "d MMM yyyy, h:mm a")} />
      )}
    </div>
  );
}
