"use client";

import { format } from "date-fns";
import { AlertCircle, Check, CheckCheck, Clock, Download, FileText, MapPin, Reply } from "lucide-react";

import { cn } from "@/lib/utils";

import type { MessageItem } from "../types";

type Props = {
  conversationId: string;
  message: MessageItem;
  onReply?: (message: MessageItem) => void;
};

export function MessageBubble({ conversationId, message, onReply }: Props) {
  const outbound = message.direction === "OUTBOUND";
  const isForm = message.type === "FORM_SUBMISSION";
  const mediaUrl = `/api/conversations/${conversationId}/messages/${message.id}/media`;

  return (
    <div className={cn("group flex w-full", outbound ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "relative max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-xs sm:max-w-[70%]",
          outbound ? "rounded-br-sm bg-emerald-600 text-white dark:bg-emerald-700" : "rounded-bl-sm border bg-card",
          message.status === "FAILED" && outbound && "bg-rose-600/90 dark:bg-rose-800",
        )}
      >
        {isForm && (
          <p className={cn("mb-1 text-xs font-semibold", outbound ? "text-white/80" : "text-primary")}>
            {message.channel === "INSTAGRAM_LEAD" ? "Instagram form" : "Facebook form"}
          </p>
        )}

        {message.replyTo && (
          <div className={cn("mb-1.5 rounded-md border-l-2 px-2 py-1 text-xs", outbound ? "border-white/60 bg-white/10" : "border-primary bg-muted")}>
            <span className="line-clamp-2">{message.replyTo.preview}</span>
          </div>
        )}

        {message.hasMedia && <Media url={mediaUrl} message={message} outbound={outbound} />}

        {message.formAnswers && (
          <dl className="space-y-1">
            {Object.entries(message.formAnswers).map(([question, answer]) => (
              <div key={question}>
                <dt className="text-[11px] text-muted-foreground">{humanize(question)}</dt>
                <dd className="break-words">{answer || "—"}</dd>
              </div>
            ))}
          </dl>
        )}

        {message.location && (
          <a
            href={`https://www.google.com/maps?q=${message.location.latitude},${message.location.longitude}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mb-1 inline-flex items-center gap-1 underline underline-offset-2"
          >
            <MapPin className="size-4" />
            Open location
          </a>
        )}

        {/* Plain text only: customer content is never rendered as HTML. */}
        {message.body && !isForm && !(message.hasMedia && message.body.startsWith("[")) && (
          <p className="whitespace-pre-wrap break-words">{message.body}</p>
        )}

        {message.status === "FAILED" && message.failureReason && (
          <p className={cn("mt-1 flex items-start gap-1 text-xs", outbound ? "text-white/90" : "text-destructive")}>
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            {message.failureReason}
          </p>
        )}

        <div className={cn("mt-1 flex items-center justify-end gap-1 text-[11px]", outbound ? "text-white/75" : "text-muted-foreground")}>
          {message.sentByName && <span className="truncate">{message.sentByName} ·</span>}
          {message.templateName && <span>Template ·</span>}
          <time dateTime={message.messageAt}>{format(new Date(message.messageAt), "HH:mm")}</time>
          {outbound && <StatusIcon status={message.status} />}
        </div>

        {onReply && message.channel === "WHATSAPP" && (
          <button
            type="button"
            onClick={() => onReply(message)}
            className={cn(
              "absolute top-1 hidden rounded-full border bg-background p-1 text-muted-foreground shadow-sm hover:text-foreground group-hover:block focus-visible:block",
              outbound ? "-left-8" : "-right-8",
            )}
            aria-label="Reply to this message"
          >
            <Reply className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

function Media({ url, message, outbound }: { url: string; message: MessageItem; outbound: boolean }) {
  const mime = message.mimeType ?? "";

  if (message.type === "IMAGE" || mime.startsWith("image/")) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="mb-1 block">
        {/* eslint-disable-next-line @next/next/no-img-element -- authenticated API route, not a static asset */}
        <img src={url} alt={message.body ?? "Image"} loading="lazy" className="max-h-72 w-auto rounded-lg object-contain" />
      </a>
    );
  }
  if (message.type === "AUDIO" || mime.startsWith("audio/")) {
    return <audio controls preload="none" src={url} className="mb-1 max-w-full" />;
  }
  if (message.type === "VIDEO" || mime.startsWith("video/")) {
    return <video controls preload="none" src={url} className="mb-1 max-h-72 rounded-lg" />;
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn("mb-1 flex items-center gap-2 rounded-lg border px-2.5 py-2", outbound ? "border-white/30 bg-white/10" : "bg-muted/50")}
    >
      <FileText className="size-5 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-xs">{message.fileName ?? "Document"}</span>
      <Download className="size-4 shrink-0" />
    </a>
  );
}

function StatusIcon({ status }: { status: MessageItem["status"] }) {
  switch (status) {
    case "PENDING":
      return <Clock className="size-3.5" aria-label="Sending" />;
    case "SENT":
      return <Check className="size-3.5" aria-label="Sent" />;
    case "DELIVERED":
      return <CheckCheck className="size-3.5" aria-label="Delivered" />;
    case "READ":
      return <CheckCheck className="size-3.5 text-sky-200" aria-label="Read" />;
    case "FAILED":
      return <AlertCircle className="size-3.5" aria-label="Failed" />;
    default:
      return null;
  }
}

// "which_country_do_you_want_to_study_in?" -> "Which country do you want to study in?"
function humanize(key: string): string {
  const text = key.replace(/_/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
