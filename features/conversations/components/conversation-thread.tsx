"use client";

import * as React from "react";
import { format, formatDistanceToNowStrict, isSameDay } from "date-fns";
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, Loader2, Lock, MessageSquare, RotateCcw, StickyNote } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { useConversationDetail, useConversationMessages, useConversationNotes, useUpdateConversationStatus } from "../api/use-conversations";
import type { ConversationDetail, ConversationNoteItem, MessageItem } from "../types";
import { Initials } from "./conversation-list";
import { InternalBar, NoteBubble, NoteForm } from "./internal-panel";
import { MessageBubble } from "./message-bubble";
import { MessageComposer } from "./message-composer";

type Props = {
  conversationId: string;
  onBack: () => void;
};

export function ConversationThread({ conversationId, onBack }: Props) {
  const detail = useConversationDetail(conversationId);
  const messagesQuery = useConversationMessages(conversationId);
  const notesQuery = useConversationNotes(conversationId);
  const updateStatus = useUpdateConversationStatus(conversationId);
  const [replyTo, setReplyTo] = React.useState<MessageItem | null>(null);

  // Pages: [newest, older, ...], each oldest-first -> one oldest-first list.
  const messages = React.useMemo(
    () => [...(messagesQuery.data?.pages ?? [])].reverse().flatMap((page) => page.messages),
    [messagesQuery.data],
  );

  // Messages and internal notes in time order. While older messages are not loaded yet, notes
  // older than the first loaded message wait too (they appear with "Load older messages").
  const timeline = React.useMemo(() => {
    const notes = notesQuery.data ?? [];
    const from = messagesQuery.hasNextPage ? messages[0]?.messageAt : undefined;
    const items: TimelineItem[] = [
      ...messages.map((message) => ({ kind: "message" as const, id: message.id, at: message.messageAt, message })),
      ...notes.filter((note) => !from || note.createdAt >= from).map((note) => ({ kind: "note" as const, id: `note-${note.id}`, at: note.createdAt, note })),
    ];
    return items.sort((a, b) => a.at.localeCompare(b.at));
  }, [messages, notesQuery.data, messagesQuery.hasNextPage]);

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const stickToBottom = React.useRef(true);
  const heightBeforeOlder = React.useRef<number | null>(null);
  const lastItemId = timeline.at(-1)?.id;

  // New message or note at the bottom: follow it only if the user was already at the bottom.
  React.useEffect(() => {
    const element = scrollRef.current;
    if (element && stickToBottom.current) element.scrollTop = element.scrollHeight;
  }, [lastItemId]);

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

      <InternalBar conversation={conversation} />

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
        ) : timeline.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">No messages yet.</p>
        ) : (
          timeline.map((item, index) => (
            <React.Fragment key={item.id}>
              {(index === 0 || !isSameDay(new Date(timeline[index - 1].at), new Date(item.at))) && (
                <div className="flex justify-center py-1">
                  <span className="rounded-full bg-background px-2.5 py-0.5 text-[11px] text-muted-foreground shadow-xs">
                    {format(new Date(item.at), "d MMM yyyy")}
                  </span>
                </div>
              )}
              {item.kind === "note" ? (
                <NoteBubble note={item.note} />
              ) : (
                <MessageBubble conversationId={conversationId} message={item.message} onReply={conversation.canSend ? setReplyTo : undefined} />
              )}
            </React.Fragment>
          ))
        )}
      </div>

      <Composer conversation={conversation} replyTo={replyTo} onClearReply={() => setReplyTo(null)} />
    </div>
  );
}

type TimelineItem =
  | { kind: "message"; id: string; at: string; message: MessageItem }
  | { kind: "note"; id: string; at: string; note: ConversationNoteItem };

/**
 * Reply to the student, or write an internal note (staff only). People who cannot message the
 * student (Filing / Teaching / Finance on a routed chat) only get the note box.
 */
function Composer({ conversation, replyTo, onClearReply }: { conversation: ConversationDetail; replyTo: MessageItem | null; onClearReply: () => void }) {
  const [mode, setMode] = React.useState<"reply" | "note">("reply");
  if (!conversation.canNote) return <MessageComposer conversation={conversation} replyTo={replyTo} onClearReply={onClearReply} />;

  if (!conversation.canSend) {
    return (
      <div className="border-t">
        <p className="flex items-center gap-2 bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
          <Lock className="size-3.5 shrink-0" />
          {conversation.route ? "Answer Reception with an internal note; they reply to the student." : conversation.sendBlockedReason}
        </p>
        <NoteForm conversationId={conversation.id} />
      </div>
    );
  }

  return (
    <div className="border-t">
      <div className="flex gap-1 px-3 pt-2" role="tablist" aria-label="Reply or internal note">
        {([
          { value: "reply", label: "Reply to student", icon: MessageSquare },
          { value: "note", label: "Internal note", icon: StickyNote },
        ] as const).map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={mode === tab.value}
            onClick={() => setMode(tab.value)}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              mode === tab.value ? (tab.value === "note" ? "bg-amber-500/15 text-amber-900 dark:text-amber-200" : "bg-primary text-primary-foreground") : "text-muted-foreground hover:bg-muted",
            )}
          >
            <tab.icon className="size-3.5" /> {tab.label}
          </button>
        ))}
      </div>
      {mode === "note" ? (
        <NoteForm conversationId={conversation.id} />
      ) : (
        <div className="[&>div]:border-t-0">
          <MessageComposer conversation={conversation} replyTo={replyTo} onClearReply={onClearReply} />
        </div>
      )}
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
