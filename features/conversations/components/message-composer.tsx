"use client";

import * as React from "react";
import { FileText, Loader2, Lock, Paperclip, Plus, Send, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { uploadFile } from "@/components/resuable-components/file-upload/upload-file";
import { formatBytes, type UploadedFile } from "@/lib/uploads/upload-purposes";
import type { WhatsAppContent } from "@/features/messaging/whatsapp-message-content";

import { useSendMessage } from "../api/use-conversations";
import type { ConversationDetail, MessageItem } from "../types";

type Props = {
  conversation: ConversationDetail;
  replyTo: MessageItem | null;
  onClearReply: () => void;
};

export function MessageComposer({ conversation, replyTo, onClearReply }: Props) {
  const send = useSendMessage(conversation.id);
  const windowOpen = Boolean(conversation.windowExpiresAt);
  const [mode, setMode] = React.useState<"message" | "template">(windowOpen ? "message" : "template");
  // One key per message being written; kept after a failure so a retry never double-sends,
  // cleared after success so the next message gets a new one.
  const keyRef = React.useRef<{ fingerprint: string; id: string } | null>(null);

  async function submit(content: WhatsAppContent): Promise<boolean> {
    const fingerprint = JSON.stringify([conversation.id, replyTo?.id, content]);
    if (keyRef.current?.fingerprint !== fingerprint) keyRef.current = { fingerprint, id: crypto.randomUUID() };
    try {
      await send.mutateAsync({ content, idempotencyKey: keyRef.current.id, replyToMessageId: replyTo?.id });
      keyRef.current = null;
      onClearReply();
      return true;
    } catch {
      return false; // toast shown by the hook; the failed message is also visible in the thread
    }
  }

  if (!conversation.canSend) {
    return (
      <div className="flex items-center gap-2 border-t bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        <Lock className="size-4 shrink-0" />
        {conversation.sendBlockedReason}
      </div>
    );
  }

  const effectiveMode = windowOpen ? mode : "template";

  return (
    <div className="border-t bg-background">
      {replyTo && effectiveMode === "message" && (
        <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2 text-xs">
          <span className="min-w-0 flex-1 truncate border-l-2 border-primary pl-2">{replyTo.body ?? `[${replyTo.type.toLowerCase()}]`}</span>
          <button type="button" onClick={onClearReply} aria-label="Cancel reply" className="text-muted-foreground hover:text-foreground">
            <X className="size-4" />
          </button>
        </div>
      )}

      {!windowOpen && (
        <p className="px-4 pt-3 text-xs text-muted-foreground">
          More than 24 hours since the customer&apos;s last WhatsApp message: only an approved template can be sent.
        </p>
      )}

      {effectiveMode === "message" ? (
        <MessageForm isSending={send.isPending} onSubmit={submit} onUseTemplate={() => setMode("template")} />
      ) : (
        <TemplateForm isSending={send.isPending} onSubmit={submit} onCancel={windowOpen ? () => setMode("message") : undefined} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function MessageForm({
  isSending,
  onSubmit,
  onUseTemplate,
}: {
  isSending: boolean;
  onSubmit: (content: WhatsAppContent) => Promise<boolean>;
  onUseTemplate: () => void;
}) {
  const [text, setText] = React.useState("");
  const [file, setFile] = React.useState<UploadedFile | null>(null);
  const [uploadProgress, setUploadProgress] = React.useState<number | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const trimmed = text.trim();
  const canSend = !isSending && uploadProgress === null && (Boolean(trimmed) || Boolean(file));

  async function handleSend() {
    if (!canSend) return;
    const content: WhatsAppContent = file
      ? {
          type: "media",
          kind: file.mimeType === "application/pdf" ? "document" : "image",
          fileId: file.id,
          ...(trimmed ? { caption: trimmed.slice(0, 1024) } : {}),
          ...(file.mimeType === "application/pdf" ? { fileName: file.name } : {}),
        }
      : { type: "text", text: trimmed };

    if (await onSubmit(content)) {
      setText("");
      setFile(null);
    }
  }

  async function handleFile(selected: File | undefined) {
    if (!selected) return;
    setUploadProgress(0);
    try {
      const uploaded = await uploadFile("WHATSAPP_ATTACHMENT", selected, setUploadProgress).promise;
      setFile(uploaded);
    } catch (error) {
      toast.add({ title: "Upload failed", description: error instanceof Error ? error.message : "Please try again." });
    } finally {
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2 p-3">
      {(file || uploadProgress !== null) && (
        <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs">
          <FileText className="size-4 shrink-0" />
          {file ? (
            <>
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <span className="text-muted-foreground">{formatBytes(file.sizeBytes)}</span>
              <button type="button" onClick={() => setFile(null)} aria-label="Remove attachment" className="text-muted-foreground hover:text-foreground">
                <X className="size-4" />
              </button>
            </>
          ) : (
            <span className="flex-1">Uploading… {uploadProgress}%</span>
          )}
        </div>
      )}

      <div className="flex items-end gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          className="hidden"
          onChange={(event) => handleFile(event.target.files?.[0])}
        />
        <Button type="button" variant="ghost" size="icon" onClick={() => fileInputRef.current?.click()} disabled={isSending || uploadProgress !== null} aria-label="Attach a file (JPG, PNG or PDF)">
          <Paperclip className="size-4" />
        </Button>

        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends; Shift+Enter makes a new line.
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void handleSend();
            }
          }}
          placeholder={file ? "Add a caption (optional)" : "Type a message"}
          maxLength={file ? 1024 : 4096}
          rows={1}
          className="max-h-40 min-h-10 resize-none"
          aria-label="Message"
          disabled={isSending}
        />

        <Button type="button" size="icon" onClick={handleSend} disabled={!canSend} aria-label="Send">
          {isSending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
        </Button>
      </div>

      <button type="button" onClick={onUseTemplate} className="text-xs text-muted-foreground underline-offset-2 hover:underline">
        Send a template instead
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------

function TemplateForm({
  isSending,
  onSubmit,
  onCancel,
}: {
  isSending: boolean;
  onSubmit: (content: WhatsAppContent) => Promise<boolean>;
  onCancel?: () => void;
}) {
  // Template management (list of approved templates) comes in the templates step;
  // for now the approved name, language and variables are typed in.
  const [name, setName] = React.useState("");
  const [language, setLanguage] = React.useState("en");
  const [params, setParams] = React.useState<string[]>([]);

  const validName = /^[a-z0-9_]{1,512}$/.test(name.trim());
  const validLanguage = /^[a-z]{2,3}(_[A-Z]{2})?$/.test(language.trim());
  const canSend = !isSending && validName && validLanguage && params.every((value) => value.trim());

  async function handleSend() {
    if (!canSend) return;
    const ok = await onSubmit({
      type: "template",
      name: name.trim(),
      language: language.trim(),
      ...(params.length ? { bodyParams: params.map((value) => value.trim()) } : {}),
    });
    if (ok) setParams((current) => current.map(() => ""));
  }

  return (
    <div className="space-y-2 p-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_7rem]">
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Approved template name, e.g. follow_up" aria-label="Template name" />
        <Input value={language} onChange={(event) => setLanguage(event.target.value)} placeholder="en" aria-label="Template language" />
      </div>

      {params.map((value, index) => (
        <div key={index} className="flex gap-2">
          <Input
            value={value}
            onChange={(event) => setParams((current) => current.map((item, i) => (i === index ? event.target.value : item)))}
            placeholder={`Value for {{${index + 1}}}`}
            aria-label={`Template variable ${index + 1}`}
          />
          <Button type="button" variant="ghost" size="icon" onClick={() => setParams((current) => current.filter((_, i) => i !== index))} aria-label={`Remove variable ${index + 1}`}>
            <X className="size-4" />
          </Button>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setParams((current) => [...current, ""])} disabled={params.length >= 30}>
          <Plus className="mr-1 size-4" />
          Variable
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Back to message
          </Button>
        )}
        <Button type="button" size="sm" className="ml-auto" onClick={handleSend} disabled={!canSend}>
          {isSending ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Send className="mr-2 size-4" />}
          Send template
        </Button>
      </div>
    </div>
  );
}
