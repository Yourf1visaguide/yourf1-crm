"use client";

import * as React from "react";
import { format, isToday, isYesterday } from "date-fns";
import { ArrowLeft, Bell, BellOff, Loader2, MessageSquareText, MonitorSmartphone, Volume2, VolumeX } from "lucide-react";

import { FormDialog } from "@/components/resuable-components/form-dialog";
import { InitialsAvatar } from "@/components/resuable-components/initials-avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useIsOnline, useRealtimeStatus } from "@/lib/realtime/realtime-provider";
import type { UploadedFile } from "@/lib/uploads/upload-purposes";
import { useNow } from "@/features/lead-work/components/due-call-bar";
import { useConfirmDialogStore } from "@/store/confirm-dialog-store";

import { useChatThread, useDeleteMessage, useEditMessage, useMarkRead, useSendMessage } from "../api/use-chat";
import { desktopAlertsSupported, setChatPreference, useChatPreference } from "../chat-preferences";
import type { ChatPerson } from "../schemas";
import { ChatComposer } from "./chat-composer";
import { MessageBubble, type DisplayMessage } from "./message-bubble";

type SendInput = { body: string; fileId?: string };

function dayLabel(iso: string) {
  const date = new Date(iso);
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  return format(date, "EEEE, d MMM yyyy");
}

/** One conversation: messages (newest at the bottom), seen ticks, and the message box. */
export function ChatThread({ partner, me, myHandle, onBack }: { partner: ChatPerson; me: string; myHandle: string | null; onBack: () => void }) {
  const thread = useChatThread(partner.id);
  const send = useSendMessage();
  const markRead = useMarkRead();
  const edit = useEditMessage(partner.id);
  const remove = useDeleteMessage(partner.id);
  const openConfirm = useConfirmDialogStore((state) => state.openConfirm);
  const online = useIsOnline(partner.id);
  const now = useNow(60_000);

  // Messages being sent (shown at once; replaced by the saved message when it arrives).
  const [pending, setPending] = React.useState<DisplayMessage[]>([]);
  const inputs = React.useRef(new Map<string, SendInput>());
  const [editing, setEditing] = React.useState<DisplayMessage | null>(null);

  const pages = thread.data?.pages;
  const saved = React.useMemo(() => [...(pages ?? [])].reverse().flatMap((page) => page.messages), [pages]);
  const messages = React.useMemo<DisplayMessage[]>(() => {
    const savedIds = new Set(saved.map((message) => message.id));
    return [...saved, ...pending.filter((message) => !savedIds.has(message.id))];
  }, [saved, pending]);
  const partnerReadAt = pages?.[0]?.partnerReadAt ?? null;
  const lastIncoming = saved.filter((message) => message.senderId !== me).at(-1)?.id ?? null;
  // Each message with its day, and whether a "Today / Yesterday / date" separator goes above it.
  const rows = messages.map((message, index) => {
    const day = dayLabel(message.createdAt);
    return { message, day, showDay: index === 0 || dayLabel(messages[index - 1].createdAt) !== day };
  });

  // ------------------------------------------------------------------- seen (read receipts)
  const { mutate: markReadMutate } = markRead;
  React.useEffect(() => {
    if (!lastIncoming) return;
    const markIfVisible = () => {
      if (document.visibilityState === "visible") markReadMutate(partner.id);
    };
    markIfVisible();
    document.addEventListener("visibilitychange", markIfVisible);
    return () => document.removeEventListener("visibilitychange", markIfVisible);
  }, [lastIncoming, partner.id, markReadMutate]);

  // ------------------------------------------------------------------------------ scrolling
  const scroller = React.useRef<HTMLDivElement>(null);
  const nearBottom = React.useRef(true);
  const restoreFrom = React.useRef<number | null>(null);
  const lastId = messages.at(-1)?.id ?? null;
  const lastMine = messages.at(-1)?.senderId === me;
  const firstId = messages[0]?.id ?? null;

  React.useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    if (restoreFrom.current !== null) {
      // Older messages were added on top: keep the same message in view.
      element.scrollTop = element.scrollHeight - restoreFrom.current;
      restoreFrom.current = null;
    }
  }, [firstId]);

  React.useLayoutEffect(() => {
    const element = scroller.current;
    if (element && (nearBottom.current || lastMine)) element.scrollTop = element.scrollHeight;
  }, [lastId, lastMine]);

  function loadOlder() {
    const element = scroller.current;
    if (element) restoreFrom.current = element.scrollHeight - element.scrollTop;
    void thread.fetchNextPage();
  }

  // ---------------------------------------------------------------------------------- send
  async function deliver(id: string) {
    const input = inputs.current.get(id);
    if (!input) return;
    try {
      await send.mutateAsync({ id, toUserId: partner.id, body: input.body, fileId: input.fileId });
      inputs.current.delete(id);
    } catch (error) {
      setPending((list) => list.map((message) => (message.id === id ? { ...message, pending: "failed" } : message)));
      toast.add({ type: "error", title: "Message not sent", description: error instanceof Error ? error.message : undefined });
    }
  }

  function sendNew({ body, file }: { body: string; file: UploadedFile | null }) {
    const id = crypto.randomUUID();
    inputs.current.set(id, { body: body.trim(), fileId: file?.id });
    setPending((list) => [
      ...list,
      {
        id,
        senderId: me,
        body: body.trim(),
        attachment: file ? { name: file.name, mimeType: file.mimeType, sizeBytes: file.sizeBytes, url: "" } : null,
        createdAt: new Date().toISOString(),
        editedAt: null,
        deletedAt: null,
        pending: "sending",
      },
    ]);
    void deliver(id);
  }

  function retry(id: string) {
    setPending((list) => list.map((message) => (message.id === id ? { ...message, pending: "sending" } : message)));
    void deliver(id);
  }

  // ---------------------------------------------------------------------------------- render
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-border/70 px-3 py-2.5 sm:px-4">
        <Button variant="ghost" size="icon" className="md:hidden" onClick={onBack} aria-label="Back to chats">
          <ArrowLeft className="size-5" />
        </Button>
        <span className="relative">
          <InitialsAvatar text={partner.name} />
          {online && <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-card bg-emerald-500" aria-label="Online" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{partner.name}</p>
          <p className="truncate text-xs text-muted-foreground">{online ? "Online" : [partner.role ? partner.role.toLowerCase() : null, partner.branchName].filter(Boolean).join(" · ")}</p>
        </div>
        <AlertSettings />
      </header>

      <div
        ref={scroller}
        onScroll={(event) => {
          const element = event.currentTarget;
          nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 150;
        }}
        className="min-h-0 flex-1 space-y-1.5 overflow-y-auto bg-muted/20 px-3 py-4 sm:px-5"
      >
        {thread.isPending ? (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : thread.isError ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{thread.error.message}</p>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <MessageSquareText className="size-8" strokeWidth={1.5} />
            <p className="text-sm">No messages yet. Say hello to {partner.name.split(" ")[0]}.</p>
          </div>
        ) : (
          <>
            {thread.hasNextPage && (
              <div className="flex justify-center pb-2">
                <Button size="sm" variant="outline" onClick={loadOlder} disabled={thread.isFetchingNextPage}>
                  {thread.isFetchingNextPage && <Loader2 className="size-3.5 animate-spin" />} Load older messages
                </Button>
              </div>
            )}
            {rows.map(({ message, day, showDay }) => {
              const mine = message.senderId === me;
              return (
                <React.Fragment key={message.id}>
                  {showDay && (
                    <div className="sticky top-0 z-[1] flex justify-center py-2">
                      <span className="rounded-full border border-border/60 bg-card/90 px-3 py-0.5 text-xs text-muted-foreground shadow-sm backdrop-blur">{day}</span>
                    </div>
                  )}
                  <MessageBubble
                    message={message}
                    mine={mine}
                    seen={mine && !message.pending && partnerReadAt !== null && partnerReadAt >= message.createdAt}
                    myHandle={myHandle}
                    now={now}
                    onEdit={() => setEditing(message)}
                    onRetry={() => retry(message.id)}
                    onDelete={() =>
                      openConfirm({
                        title: "Delete this message?",
                        description: "It will be removed for both of you.",
                        confirmLabel: "Delete",
                        variant: "destructive",
                        onConfirm: async () => {
                          await remove.mutateAsync(message.id);
                        },
                      })
                    }
                  />
                </React.Fragment>
              );
            })}
          </>
        )}
      </div>

      <ChatComposer onSend={sendNew} disabled={thread.isError} />

      {editing && (
        <EditDialog
          initial={editing.body}
          pending={edit.isPending}
          onClose={() => setEditing(null)}
          onSave={(body) => edit.mutate({ id: editing.id, body }, { onSuccess: () => setEditing(null) })}
        />
      )}
    </div>
  );
}

function EditDialog({ initial, pending, onClose, onSave }: { initial: string; pending: boolean; onClose: () => void; onSave: (body: string) => void }) {
  const [body, setBody] = React.useState(initial);
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Edit message"
      description="The other person will see that it was edited."
      submitLabel="Save"
      pending={pending}
      submitDisabled={!body.trim()}
      onSubmit={() => onSave(body)}
    >
      <Textarea value={body} rows={4} maxLength={4000} onChange={(event) => setBody(event.target.value)} aria-label="Message" />
    </FormDialog>
  );
}

/** Sound and desktop pop-ups for this browser, plus the connection state. */
function AlertSettings() {
  const sound = useChatPreference("sound");
  const desktop = useChatPreference("desktop");
  const status = useRealtimeStatus();

  async function toggleDesktop() {
    if (desktop) return setChatPreference("desktop", false);
    if (!desktopAlertsSupported()) return toast.add({ type: "error", title: "This browser does not support desktop alerts" });
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (permission !== "granted") return toast.add({ type: "error", title: "Desktop alerts are blocked", description: "Allow notifications for this site in the browser settings." });
    setChatPreference("desktop", true);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Chat alerts" />}>
        {sound || desktop ? <Bell className="size-5" /> : <BellOff className="size-5" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onClick={() => setChatPreference("sound", !sound)}>
          {sound ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />} {sound ? "Turn sound off" : "Turn sound on"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void toggleDesktop()}>
          <MonitorSmartphone className="size-4" /> {desktop ? "Turn desktop alerts off" : "Turn desktop alerts on"}
        </DropdownMenuItem>
        <p className="px-2 py-1.5 text-xs text-muted-foreground">
          {status === "connected" ? "Live: messages arrive instantly." : "Not live right now: chat refreshes every few minutes."}
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
