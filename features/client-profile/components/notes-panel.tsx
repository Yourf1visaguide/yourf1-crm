"use client";

import * as React from "react";
import { format, formatDistanceToNowStrict } from "date-fns";
import { CalendarClock, Check, Loader2, MoreHorizontal, RotateCcw, Send, X } from "lucide-react";

import { InitialsAvatar } from "@/components/resuable-components/initials-avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { personHandle } from "@/features/activity/describe";
import { cn } from "@/lib/utils";
import { useConfirmDialogStore } from "@/store/confirm-dialog-store";

import { useCreateNote, useMentionSearch, useNotes, useUpdateNote } from "../api/use-profile";
import { NOTE_MAX } from "../schemas";
import type { ProfileNote } from "../server/profile-notes";
import { Eyebrow } from "./field-controls";

const MENTION_AT_CARET = /(^|[\s(])@([a-z0-9_.]{0,30})$/i;

function tomorrowAtTen() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(10, 0, 0, 0);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T10:00`;
}

/** Note text with @mentions highlighted (plain text: React escapes everything). */
function NoteBody({ body }: { body: string }) {
  const parts = body.split(/(@[a-z0-9_.]{3,30})/gi);
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <span key={index} className="font-medium text-primary">
            {part}
          </span>
        ) : (
          <React.Fragment key={index}>{part}</React.Fragment>
        ),
      )}
    </p>
  );
}

// ------------------------------------------------------------------------------ composer

function Composer({ clientId, leadId }: { clientId: string; leadId: string }) {
  const [body, setBody] = React.useState("");
  const [mention, setMention] = React.useState<{ query: string; start: number } | null>(null);
  const [highlight, setHighlight] = React.useState(0);
  const [followUp, setFollowUp] = React.useState<{ assigneeId: string; dueAt: string } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const textarea = React.useRef<HTMLTextAreaElement>(null);
  const suggestions = useMentionSearch(clientId, mention?.query ?? null);
  const people = useMentionSearch(clientId, followUp ? "" : null);
  const create = useCreateNote(clientId);
  const list = mention ? (suggestions.data ?? []) : [];

  function track(value: string, caret: number) {
    const match = MENTION_AT_CARET.exec(value.slice(0, caret));
    setMention(match ? { query: match[2].toLowerCase(), start: caret - match[2].length - 1 } : null);
    setHighlight(0);
  }

  function pick(username: string | null) {
    if (!mention || !username || !textarea.current) return;
    const caret = textarea.current.selectionStart;
    const next = `${body.slice(0, mention.start)}@${username} ${body.slice(caret)}`;
    setBody(next);
    setMention(null);
    const position = mention.start + username.length + 2;
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(position, position);
    });
  }

  async function submit() {
    setError(null);
    if (!body.trim()) return;
    if (followUp && !followUp.assigneeId) {
      setError("Choose who should do the follow-up.");
      return;
    }
    try {
      await create.mutateAsync({ leadId, body: body.trim(), followUp: followUp ? { assigneeId: followUp.assigneeId, dueAt: new Date(followUp.dueAt).toISOString() } : null });
      setBody("");
      setFollowUp(null);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not add the note.");
    }
  }

  const assigneeItems = (people.data ?? []).map((person) => ({ value: person.id, label: `@${person.username ?? person.name} · ${person.name}` }));

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-4 focus-within:border-foreground/25 sm:p-5">
      <div className="relative">
        <Textarea
          ref={textarea}
          value={body}
          maxLength={NOTE_MAX}
          rows={3}
          placeholder="Write a note… type @ to mention a colleague"
          className="min-h-20 resize-none border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0"
          onChange={(event) => {
            setBody(event.target.value);
            track(event.target.value, event.target.selectionStart);
          }}
          onClick={(event) => track(body, event.currentTarget.selectionStart)}
          onKeyDown={(event) => {
            if (list.length > 0) {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setHighlight((current) => (current + (event.key === "ArrowDown" ? 1 : list.length - 1)) % list.length);
                return;
              }
              if (event.key === "Enter" || event.key === "Tab") {
                event.preventDefault();
                pick(list[highlight]?.username ?? null);
                return;
              }
              if (event.key === "Escape") {
                setMention(null);
                return;
              }
            }
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void submit();
            }
          }}
        />
        {list.length > 0 && (
          <ul role="listbox" className="absolute left-0 top-full z-20 mt-1 w-72 overflow-hidden rounded-xl border bg-popover p-1 shadow-lg">
            {list.map((person, index) => (
              <li key={person.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={index === highlight}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    pick(person.username);
                  }}
                  className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm", index === highlight && "bg-muted")}
                >
                  <InitialsAvatar text={person.username ?? person.name} size="sm" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">@{person.username}</span>
                    <span className="block truncate text-xs text-muted-foreground">{person.name}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {followUp && (
        <div className="mt-3 grid gap-3 rounded-xl border border-dashed p-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <div className="space-y-1.5">
            <Eyebrow>Follow-up for</Eyebrow>
            <Select items={assigneeItems} value={followUp.assigneeId} onValueChange={(value) => setFollowUp({ ...followUp, assigneeId: value ?? "" })}>
              <SelectTrigger className="w-full" aria-label="Follow-up for">
                <SelectValue
                  placeholder={people.isPending ? "Loading…" : assigneeItems.length === 0 ? "No colleague can open this profile" : "Choose a colleague"}
                />
              </SelectTrigger>
              <SelectContent>
                {assigneeItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Eyebrow>Due</Eyebrow>
            <Input type="datetime-local" value={followUp.dueAt} onChange={(event) => setFollowUp({ ...followUp, dueAt: event.target.value })} />
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Remove follow-up" onClick={() => setFollowUp(null)}>
            <X className="size-4" />
          </Button>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
        <button
          type="button"
          onClick={() => setFollowUp((current) => current ?? { assigneeId: "", dueAt: tomorrowAtTen() })}
          disabled={Boolean(followUp)}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
        >
          <CalendarClock className="size-3.5" /> Add follow-up
        </button>
        <div className="flex items-center gap-3">
          {error && <p className="text-xs text-destructive">{error}</p>}
          <span className="hidden text-[11px] text-muted-foreground sm:inline">Ctrl + Enter</span>
          <Button size="sm" onClick={() => void submit()} disabled={!body.trim() || create.isPending}>
            {create.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} Post
          </Button>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------ list

function NoteItem({ note, clientId, focused }: { note: ProfileNote; clientId: string; focused: boolean }) {
  const update = useUpdateNote(clientId);
  const openConfirm = useConfirmDialogStore((state) => state.openConfirm);
  const ref = React.useRef<HTMLLIElement>(null);
  const author = personHandle(note.author);
  const follow = note.followUp;
  const done = follow?.status === "COMPLETED";
  // "Now" taken once when the note appears (render must stay pure); the list refreshes after changes.
  const [now] = React.useState(() => Date.now());
  const overdue = follow && !done && follow.dueAt && new Date(follow.dueAt).getTime() < now;

  React.useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focused]);

  return (
    <li ref={ref} id={`note-${note.id}`} className={cn("group relative flex gap-3.5 rounded-xl px-3 py-4 transition-colors sm:px-4", focused && "bg-primary/4 ring-1 ring-primary/30")}>
      <InitialsAvatar text={author} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span className="text-sm font-medium text-foreground" title={note.author.name}>
            @{author}
          </span>
          <time dateTime={note.createdAt} title={format(new Date(note.createdAt), "d MMM yyyy, h:mm a")}>
            {formatDistanceToNowStrict(new Date(note.createdAt), { addSuffix: true })}
          </time>
          {note.leadCode && <span className="font-mono">· {note.leadCode.slice(-8)}</span>}
        </div>
        <NoteBody body={note.body} />
        {follow && (
          <div className={cn("mt-2 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-1.5 text-xs", done ? "border-emerald-500/25 text-emerald-700 dark:text-emerald-400" : overdue ? "border-rose-500/30 text-rose-700 dark:text-rose-400" : "border-border/80")}>
            <span className="inline-flex items-center gap-1.5 font-medium">
              {done ? <Check className="size-3.5" /> : <CalendarClock className="size-3.5" />}
              Follow-up · @{personHandle(follow.assignee)}
            </span>
            <span className="text-muted-foreground">
              {done && follow.completedAt
                ? `done ${formatDistanceToNowStrict(new Date(follow.completedAt), { addSuffix: true })}`
                : follow.dueAt
                  ? `${overdue ? "overdue · was due" : "due"} ${format(new Date(follow.dueAt), "d MMM, h:mm a")}`
                  : "no due date"}
            </span>
            {note.canComplete && (
              <button
                type="button"
                disabled={update.isPending}
                onClick={() => update.mutate({ noteId: note.id, type: done ? "reopen_follow_up" : "complete_follow_up" })}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-foreground hover:bg-muted"
              >
                {done ? <RotateCcw className="size-3" /> : <Check className="size-3" />} {done ? "Reopen" : "Mark done"}
              </button>
            )}
          </div>
        )}
      </div>
      {note.canHide && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="size-7 opacity-0 group-hover:opacity-100 data-popup-open:opacity-100" aria-label="Note options" />}>
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              variant="destructive"
              onClick={() =>
                openConfirm({
                  title: "Remove this note?",
                  description: "It disappears from the profile. The history keeps a record that a note was removed.",
                  confirmLabel: "Remove",
                  onConfirm: async () => {
                    await update.mutateAsync({ noteId: note.id, type: "hide" });
                  },
                })
              }
            >
              Remove note
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}

/** Notes & follow-ups: the team's conversation about this client. */
export function NotesPanel({ clientId, leadId, canAdd, seesAll, focusNoteId }: { clientId: string; leadId: string; canAdd: boolean; seesAll: boolean; focusNoteId: string | null }) {
  const notes = useNotes(clientId, focusNoteId);
  const items = notes.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {canAdd && <Composer clientId={clientId} leadId={leadId} />}
      <p className="text-xs text-muted-foreground">
        {seesAll ? "You see every note on this client (admin)." : "You see notes you wrote, were mentioned in, or were given as a follow-up."}
      </p>
      {notes.isPending ? (
        <div className="flex justify-center py-10 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : notes.isError ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">{notes.error.message}</p>
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">No notes yet. Start the conversation above.</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {items.map((note) => (
            <NoteItem key={note.id} note={note} clientId={clientId} focused={note.id === focusNoteId} />
          ))}
        </ul>
      )}
      {notes.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="ghost" onClick={() => notes.fetchNextPage()} disabled={notes.isFetchingNextPage}>
            {notes.isFetchingNextPage ? "Loading…" : "Older notes"}
          </Button>
        </div>
      )}
    </div>
  );
}
