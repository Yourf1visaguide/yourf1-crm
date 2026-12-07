"use client";

import * as React from "react";
import { FileText, Loader2, Paperclip, SendHorizontal, X } from "lucide-react";

import { uploadFile } from "@/components/resuable-components/file-upload/upload-file";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { formatBytes, getUploadPurpose, type UploadedFile } from "@/lib/uploads/upload-purposes";

import { MAX_MESSAGE_LENGTH } from "../schemas";
import { EmojiPicker } from "./emoji-picker";

type Attachment = { status: "uploading"; name: string; percent: number; abort: () => void } | { status: "ready"; file: UploadedFile };

const RULES = getUploadPurpose("CHAT_FILE");
const ACCEPT = Object.values(RULES.accept).flat().join(",");

/**
 * Message box: text (Enter sends, Shift+Enter = new line), emoji, one photo/PDF.
 * The file is uploaded first (checked on the server), then sent with the message.
 */
export function ChatComposer({ onSend, disabled }: { onSend: (input: { body: string; file: UploadedFile | null }) => void; disabled?: boolean }) {
  const [body, setBody] = React.useState("");
  const [attachment, setAttachment] = React.useState<Attachment | null>(null);
  const textarea = React.useRef<HTMLTextAreaElement>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);

  const uploading = attachment?.status === "uploading";
  const canSend = !disabled && !uploading && (body.trim().length > 0 || attachment?.status === "ready");

  function send() {
    if (!canSend) return;
    onSend({ body, file: attachment?.status === "ready" ? attachment.file : null });
    setBody("");
    setAttachment(null);
    textarea.current?.focus();
  }

  function pickFile(file: File | undefined) {
    if (!file) return;
    if (file.size > RULES.maxSizeBytes) {
      toast.add({ type: "error", title: "File too large", description: `The limit is ${formatBytes(RULES.maxSizeBytes)}.` });
      return;
    }
    const upload = uploadFile("CHAT_FILE", file, (percent) =>
      setAttachment((current) => (current?.status === "uploading" ? { ...current, percent } : current)),
    );
    setAttachment({ status: "uploading", name: file.name, percent: 0, abort: upload.abort });
    upload.promise.then(
      (uploaded) => setAttachment({ status: "ready", file: uploaded }),
      (error: Error) => {
        setAttachment(null);
        if (error.name !== "UploadAbortedError") toast.add({ type: "error", title: "Could not upload the file", description: error.message });
      },
    );
  }

  function removeAttachment() {
    if (attachment?.status === "uploading") attachment.abort();
    // Uploaded but not sent: delete it now (the server would also clean it up after 24 h).
    if (attachment?.status === "ready") void fetch(`/api/files/${attachment.file.id}`, { method: "DELETE" }).catch(() => {});
    setAttachment(null);
  }

  function insertEmoji(emoji: string) {
    const element = textarea.current;
    const start = element?.selectionStart ?? body.length;
    const end = element?.selectionEnd ?? body.length;
    setBody(body.slice(0, start) + emoji + body.slice(end));
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  return (
    <div className="border-t border-border/70 bg-card/80 p-2 sm:p-3">
      {attachment && (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-border/70 bg-muted/40 px-3 py-2 text-sm">
          {attachment.status === "uploading" ? <Loader2 className="size-4 shrink-0 animate-spin" /> : <FileText className="size-4 shrink-0" />}
          <span className="min-w-0 flex-1 truncate">{attachment.status === "uploading" ? attachment.name : attachment.file.name}</span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {attachment.status === "uploading" ? `${attachment.percent}%` : formatBytes(attachment.file.sizeBytes)}
          </span>
          <Button type="button" variant="ghost" size="icon-sm" onClick={removeAttachment} aria-label="Remove attachment">
            <X className="size-4" />
          </Button>
        </div>
      )}
      <div className="flex items-end gap-1">
        <EmojiPicker onPick={insertEmoji} disabled={disabled} />
        <Button type="button" variant="ghost" size="icon" aria-label="Attach a photo or PDF" disabled={disabled || Boolean(attachment)} onClick={() => fileInput.current?.click()}>
          <Paperclip className="size-5" />
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={(event) => {
            pickFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <Textarea
          ref={textarea}
          value={body}
          rows={1}
          maxLength={MAX_MESSAGE_LENGTH}
          disabled={disabled}
          placeholder="Write a message"
          aria-label="Message"
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send();
            }
          }}
          className="max-h-40 min-h-10 flex-1 resize-none py-2.5"
        />
        <Button type="button" size="icon" onClick={send} disabled={!canSend} aria-label="Send">
          <SendHorizontal className="size-4" />
        </Button>
      </div>
    </div>
  );
}
