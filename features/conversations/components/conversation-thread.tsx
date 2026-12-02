"use client";

import * as React from "react";
import { format, formatDistanceToNowStrict, isSameDay } from "date-fns";
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, Loader2, RotateCcw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { useConversationDetail, useConversationMessages, useUpdateConversationStatus } from "../api/use-conversations";
import type { MessageItem } from "../types";
import { Initials } from "./conversation-list";
import { MessageBubble } from "./message-bubble";
import { MessageComposer } from "./message-composer";

type Props = {
  conversationId: string;
  onBack: () => void;
};

export function ConversationThread({ conversationId, onBack }: Props) {
  const detail = useConversationDetail(conversationId);
  const messagesQuery = useConversationMessages(conversationId);
  const updateStatus = useUpdateConversationStatus(conversationId);
  const [replyTo, setReplyTo] = React.useState<MessageItem | null>(null);

  // Pages: [newest, older, ...], each oldest-first -> one oldest-first list.
  const messages = React.useMemo(
    () => [...(messagesQuery.data?.pages ?? [])].reverse().flatMap((page) => page.messages),
    [messagesQuery.data],
  );

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const stickToBottom = React.useRef(true);
  const heightBeforeOlder = React.useRef<number | null>(null);
  const lastMessageId = messages.at(-1)?.id;

  // New message at the bottom: follow it only if the user was already at the bottom.
  React.useEffect(() => {
    const element = scrollRef.current;
    if (element && stickToBottom.current) element.scrollTop = element.scrollHeight;
  }, [lastMessageId]);

  // Older messages loaded at the top: keep the same message in view.
  React.useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element && heightBeforeOlder.current !== null) {
      element.scrollTop += element.scrollHeight - heightBeforeOlder.current;
      heightBeforeOlder.current = null;
    }
  }, [messagesQuery.data?.pages.length]);

  function loadOlder() {
    heightBeforeOlder.current = scrollRef.current?.scrollHeight ?? null;
    void messagesQuery.fetchNextPage();
  }

  if (detail.isPending) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  if (detail.isError) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
        <AlertCircle className="size-5 text-destructive" />
        {detail.error.message}
        <Button variant="outline" size="sm" onClick={onBack}>Back to conversations</Button>
      </div>
    );
  }

  const conversation = detail.data;
  const closed = conversation.status === "CLOSED";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 border-b px-3 py-2.5 sm:px-4">
        <Button variant="ghost" size="icon" className="md:hidden" onClick={onBack} aria-label="Back to conversations">
          <ArrowLeft className="size-4" />
        </Button>
        <Initials name={conversation.displayName} />

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{conversation.displayName}</p>
          <p className="truncate text-xs text-muted-foreground">
            {conversation.handle}
            {conversation.lead && ` · ${conversation.lead.leadCode}`}
            {conversation.assignedTo && ` · ${conversation.assignedTo.name}`}
          </p>
        </div>

        <WindowChip expiresAt={conversation.windowExpiresAt} />

        {conversation.canSend && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => updateStatus.mutate(closed ? "OPEN" : "CLOSED")}
            disabled={updateStatus.isPending}
          >
            {closed ? <RotateCcw className="mr-1.5 size-4" /> : <CheckCircle2 className="mr-1.5 size-4" />}
            <span className="hidden sm:inline">{closed ? "Reopen" : "Close"}</span>
          </Button>
        )}
      </div>

      {!conversation.phone && conversation.username && (
        <p className="border-b bg-amber-500/10 px-4 py-2 text-xs text-amber-800 dark:text-amber-300">
          WhatsApp username only (@{conversation.username}): no phone number yet, reply here on WhatsApp.
        </p>
      )}

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={(event) => {
          const element = event.currentTarget;
          stickToBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
        }}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-muted/20 px-3 py-4 sm:px-6"
      >
        {messagesQuery.hasNextPage && (
          <div className="flex justify-center">
            <Button variant="ghost" size="sm" onClick={loadOlder} disabled={messagesQuery.isFetchingNextPage}>
              {messagesQuery.isFetchingNextPage && <Loader2 className="mr-2 size-4 animate-spin" />}
              Load older messages
            </Button>
          </div>
        )}

        {messagesQuery.isPending ? (
          <div className="flex justify-center p-6 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : messages.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">No messages yet.</p>
        ) : (
          messages.map((message, index) => (
            <React.Fragment key={message.id}>
              {(index === 0 || !isSameDay(new Date(messages[index - 1].messageAt), new Date(message.messageAt))) && (
                <div className="flex justify-center py-1">
                  <span className="rounded-full bg-background px-2.5 py-0.5 text-[11px] text-muted-foreground shadow-xs">
                    {format(new Date(message.messageAt), "d MMM yyyy")}
                  </span>
                </div>
              )}
              <MessageBubble conversationId={conversationId} message={message} onReply={conversation.canSend ? setReplyTo : undefined} />
            </React.Fragment>
          ))
        )}
      </div>

      <MessageComposer conversation={conversation} replyTo={replyTo} onClearReply={() => setReplyTo(null)} />
    </div>
  );
}

function WindowChip({ expiresAt }: { expiresAt: string | null }) {
  if (!expiresAt) {
    return (
      <Badge variant="neutral" className="hidden gap-1 sm:inline-flex" title="Only approved templates can be sent">
        <Clock className="size-3" />
        Templates only
      </Badge>
    );
  }
  return (
    <Badge variant="success" className="hidden gap-1 sm:inline-flex" title="Free-form replies allowed until the 24-hour window closes">
      <Clock className="size-3" />
      {formatDistanceToNowStrict(new Date(expiresAt))} left
    </Badge>
  );
}
