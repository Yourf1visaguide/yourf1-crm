"use client";

import * as React from "react";
import { format, formatDistanceToNowStrict } from "date-fns";
import { Check, Clock, Forward, Loader2, Lock, StickyNote, Tags, X } from "lucide-react";

import { FormDialog } from "@/components/resuable-components/form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import { useAddNote, useClearRouting, useRouteConversation, useSetTags } from "../api/use-conversations";
import { INBOX_TAGS, INBOX_TAG_LABEL, NOTE_MAX, ROUTE_DEPARTMENTS, ROUTE_DEPARTMENT_LABEL, type InboxTag, type RouteDepartment } from "../routing";
import type { ConversationDetail, ConversationNoteItem } from "../types";

/**
 * Staff-only parts of a chat (15 Dec): tags, routing to Filing / Teaching / Finance, the reply-time
 * chip and internal notes. Nothing here is ever sent to the student.
 */

// ------------------------------------------------------------------------------- header bar

export function InternalBar({ conversation }: { conversation: ConversationDetail }) {
  const [routing, setRouting] = React.useState(false);
  const clear = useClearRouting(conversation.id);
  const route = conversation.route;
  const showBar = route || conversation.tags.length > 0 || conversation.canTag || conversation.canRoute || conversation.replyDueAt;
  if (!showBar) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-muted/30 px-3 py-2 text-xs sm:px-4">
      <ReplyClock dueAt={conversation.replyDueAt} overdue={conversation.replyOverdue} />

      {route && (
        <span className={cn("inline-flex items-center gap-1.5 rounded-md border px-2 py-1", route.answeredAt ? "border-emerald-500/30 bg-emerald-500/5" : "border-amber-500/40 bg-amber-500/10")}>
          <Forward className="size-3.5" />
          <span>
            Routed to <span className="font-medium">{ROUTE_DEPARTMENT_LABEL[route.department]}</span>
            {route.routedBy ? ` by ${route.routedBy}` : ""}
            {route.routedAt ? ` · ${formatDistanceToNowStrict(new Date(route.routedAt))} ago` : ""}
            {" · "}
            {route.answeredAt ? <span className="font-medium text-emerald-700 dark:text-emerald-400">answered</span> : "waiting for an answer"}
          </span>
          {conversation.canRoute && (
            <button type="button" onClick={() => clear.mutate()} disabled={clear.isPending} className="ml-1 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Clear routing" title="Done: the department no longer sees this chat">
              {clear.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}
            </button>
          )}
        </span>
      )}

      {conversation.tags.map((tag) => (
        <Badge key={tag} variant="neutral">{INBOX_TAG_LABEL[tag]}</Badge>
      ))}

      <span className="ml-auto flex items-center gap-1.5">
        {conversation.canTag && <TagMenu conversationId={conversation.id} tags={conversation.tags} />}
        {conversation.canRoute && (
          <Button size="sm" variant="outline" className="h-7" onClick={() => setRouting(true)}>
            <Forward className="size-3.5" /> {route ? "Route again" : "Route"}
          </Button>
        )}
      </span>

      {routing && <RouteDialog conversationId={conversation.id} current={route?.department ?? null} onClose={() => setRouting(false)} />}
    </div>
  );
}

function ReplyClock({ dueAt, overdue }: { dueAt: string | null; overdue: boolean }) {
  if (overdue) {
    return (
      <Badge variant="danger" className="gap-1" title="No staff reply within the set time. Admin has been alerted.">
        <Clock className="size-3" /> Reply overdue
      </Badge>
    );
  }
  if (!dueAt) return null;
  return (
    <Badge variant="warning" className="gap-1" title={`A staff reply is due by ${format(new Date(dueAt), "d MMM, HH:mm")}`}>
      <Clock className="size-3" /> Reply due in {formatDistanceToNowStrict(new Date(dueAt))}
    </Badge>
  );
}

function TagMenu({ conversationId, tags }: { conversationId: string; tags: InboxTag[] }) {
  const setTags = useSetTags(conversationId);
  const toggle = (tag: InboxTag) => setTags.mutate(tags.includes(tag) ? tags.filter((item) => item !== tag) : [...tags, tag]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="sm" variant="outline" className="h-7" disabled={setTags.isPending} />}>
        {setTags.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Tags className="size-3.5" />} Tags
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>Internal tags (staff only)</DropdownMenuLabel>
        {INBOX_TAGS.map((tag) => (
          <DropdownMenuCheckboxItem key={tag.value} checked={tags.includes(tag.value)} onCheckedChange={() => toggle(tag.value)}>
            {tag.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const DEPARTMENT_ITEMS = ROUTE_DEPARTMENTS.map((value) => ({ value, label: ROUTE_DEPARTMENT_LABEL[value] }));

function RouteDialog({ conversationId, current, onClose }: { conversationId: string; current: RouteDepartment | null; onClose: () => void }) {
  const route = useRouteConversation(conversationId);
  const [department, setDepartment] = React.useState<RouteDepartment | "">(current ?? "");
  const [question, setQuestion] = React.useState("");
  const ready = Boolean(department) && question.trim().length > 0;

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Route to a department"
      description="The department sees this chat and answers you with an internal note. You then reply to the student. The student never sees any of this."
      icon={<Forward className="size-5" />}
      submitLabel="Route"
      pending={route.isPending}
      submitDisabled={!ready}
      onSubmit={() => department && route.mutate({ department, question: question.trim() }, { onSuccess: onClose })}
    >
      <div className="space-y-2">
        <Label htmlFor="route-department">Department</Label>
        <Select items={DEPARTMENT_ITEMS} value={department || null} onValueChange={(value) => value && setDepartment(value as RouteDepartment)}>
          <SelectTrigger id="route-department" className="w-full">
            <SelectValue placeholder="Filing, Teaching or Finance" />
          </SelectTrigger>
          <SelectContent>
            {DEPARTMENT_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="route-question">What do you need from them?</Label>
        <Textarea id="route-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={NOTE_MAX} rows={4} placeholder="e.g. Student asks when the visa file will be submitted." />
      </div>
    </FormDialog>
  );
}

// ------------------------------------------------------------------------------- thread note

export function NoteBubble({ note }: { note: ConversationNoteItem }) {
  return (
    <div className="flex justify-center">
      <div className="w-full max-w-[85%] rounded-xl border border-amber-500/30 bg-amber-50 px-3 py-2 text-sm text-amber-950 shadow-xs dark:bg-amber-500/10 dark:text-amber-100">
        <p className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
          {note.routedTo ? <Forward className="size-3" /> : <StickyNote className="size-3" />}
          {note.routedTo ? `Routed to ${ROUTE_DEPARTMENT_LABEL[note.routedTo]}` : "Internal note"} · {note.author.name} · {format(new Date(note.createdAt), "HH:mm")}
          <span className="inline-flex items-center gap-0.5 font-normal opacity-80"><Lock className="size-2.5" /> staff only</span>
        </p>
        <p className="whitespace-pre-wrap break-words">{note.body}</p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------- note form

export function NoteForm({ conversationId, onDone }: { conversationId: string; onDone?: () => void }) {
  const add = useAddNote(conversationId);
  const [text, setText] = React.useState("");
  const trimmed = text.trim();

  function save() {
    if (!trimmed || add.isPending) return;
    add.mutate(trimmed, {
      onSuccess: () => {
        setText("");
        onDone?.();
      },
    });
  }

  return (
    <div className="space-y-2 bg-amber-50/60 p-3 dark:bg-amber-500/5">
      <div className="flex items-end gap-2">
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              save();
            }
          }}
          placeholder="Internal note for staff (the student never sees it)"
          maxLength={NOTE_MAX}
          rows={1}
          className="max-h-40 min-h-10 resize-none border-amber-500/40 bg-background"
          aria-label="Internal note"
          disabled={add.isPending}
        />
        <Button type="button" size="icon" onClick={save} disabled={!trimmed || add.isPending} aria-label="Save note">
          {add.isPending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
        </Button>
      </div>
      <p className="flex items-center gap-1 text-xs text-muted-foreground">
        <Lock className="size-3" /> Visible to staff only. Not sent on WhatsApp and does not count as a reply.
      </p>
    </div>
  );
}
