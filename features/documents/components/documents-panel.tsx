"use client";

import * as React from "react";
import { format } from "date-fns";
import {
  BellRing,
  CheckCircle2,
  CircleDashed,
  CircleSlash,
  Download,
  Eye,
  FileClock,
  FileText,
  FileWarning,
  FolderOpen,
  History,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Upload,
  XCircle,
} from "lucide-react";

import { FileUpload } from "@/components/resuable-components/file-upload/file-upload";
import { FormDialog } from "@/components/resuable-components/form-dialog";
import { ImagePreviewDialog } from "@/components/resuable-components/image-preview-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { visaType } from "@/features/applications/visa-types";
import { formatBytes, type UploadedFile } from "@/lib/uploads/upload-purposes";
import { cn } from "@/lib/utils";
import type { ApplicationDocumentStatus } from "@/prisma/generated/prisma/enums";

import { documentFileUrl, useAddDocuments, useDocuments, useReviewDocument, useUploadDocument } from "../api/use-documents";
import { DOCUMENT_STATUS } from "../document-config";
import type { DocumentItem, DocumentVersionItem, ReviewDocumentInput } from "../schemas";

type Filter = "all" | "outstanding" | "check" | "done";
type ReasonAction = "reject" | "missing" | "not_required";

const STATUS_ICON: Record<ApplicationDocumentStatus, typeof CheckCircle2> = {
  PENDING: CircleDashed,
  MISSING: FileWarning,
  RECEIVED: FileClock,
  VERIFIED: CheckCircle2,
  NOT_REQUIRED: CircleSlash,
};

const isDone = (status: ApplicationDocumentStatus) => status === "VERIFIED" || status === "NOT_REQUIRED";
const isOutstanding = (status: ApplicationDocumentStatus) => status === "PENDING" || status === "MISSING";
const shortDate = (iso: string) => format(new Date(iso), "d MMM yyyy");

/**
 * Documents of the selected (converted) lead's application. Reception and Filing upload; only
 * Filing (and Admin) verifies. Files are versions: a new upload never deletes the old one.
 */
export function DocumentsPanel({ clientId, leadId }: { clientId: string; leadId: string }) {
  const checklist = useDocuments(clientId, leadId);
  const addDocuments = useAddDocuments(clientId);
  const [filter, setFilter] = React.useState<Filter>("all");
  const [addingOther, setAddingOther] = React.useState(false);

  if (checklist.isPending) {
    return (
      <div className="flex justify-center rounded-2xl border border-border/80 bg-card p-12 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (checklist.isError) {
    return <div className="rounded-2xl border border-border/80 bg-card p-8 text-center text-sm text-muted-foreground">{checklist.error.message}</div>;
  }
  if (checklist.data.state === "not_converted") {
    return (
      <EmptyState icon={FolderOpen} title="Documents start after conversion" text="When the counsellor converts this lead, its document checklist appears here for Reception and Filing." />
    );
  }

  const data = checklist.data;
  const visa = visaType(data.applicationType);
  const total = data.items.length;
  const done = data.items.filter((item) => isDone(item.status)).length;
  const toCheck = data.items.filter((item) => item.status === "RECEIVED").length;
  const outstanding = data.items.filter((item) => isOutstanding(item.status)).length;
  const shown = data.items.filter((item) =>
    filter === "all" ? true : filter === "done" ? isDone(item.status) : filter === "check" ? item.status === "RECEIVED" : isOutstanding(item.status),
  );
  const filters: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: total },
    { id: "outstanding", label: "Waiting / missing", count: outstanding },
    { id: "check", label: "To check", count: toCheck },
    { id: "done", label: "Done", count: done },
  ];

  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
      <header className="space-y-4 border-b border-border/60 px-6 py-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {visa?.label ?? "Application"} · <span className="font-mono normal-case tracking-normal">{data.applicationCode}</span>
            </p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight">Documents</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {done} of {total} done{toCheck > 0 ? ` · ${toCheck} to check` : ""}
              {outstanding > 0 ? ` · ${outstanding} still to collect` : ""}
            </p>
          </div>
          {data.canAdd && (
            <div className="flex flex-wrap gap-2">
              {data.fromListAvailable > 0 && (
                <Button variant="outline" disabled={addDocuments.isPending} onClick={() => addDocuments.mutate({ kind: "from_list", leadId })}>
                  {addDocuments.isPending ? <Loader2 className="size-4 animate-spin" /> : <ListPlus className="size-4" />} Add from list ({data.fromListAvailable})
                </Button>
              )}
              <Button variant="outline" onClick={() => setAddingOther(true)}>
                <Plus className="size-4" /> Other document
              </Button>
            </div>
          )}
        </div>
        {total > 0 && (
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Documents done">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.round((done / total) * 100)}%` }} />
          </div>
        )}
        <div role="tablist" aria-label="Filter documents" className="flex flex-wrap gap-1.5">
          {filters.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors",
                filter === item.id ? "border-foreground bg-foreground text-background" : "border-border/80 text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label} <span className="ml-0.5 opacity-70">{item.count}</span>
            </button>
          ))}
        </div>
      </header>

      {total === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="No documents on this checklist"
          text="The document list for this visa type is empty. An administrator can set it up in Settings → Documents, then use “Add from list”."
          bare
        />
      ) : shown.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-muted-foreground">Nothing here.</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {shown.map((item) => (
            <DocumentRow key={item.id} clientId={clientId} item={item} canUpload={data.canUpload} canVerify={data.canVerify} />
          ))}
        </ul>
      )}

      {addingOther && <OtherDocumentDialog clientId={clientId} leadId={leadId} onClose={() => setAddingOther(false)} />}
    </section>
  );
}

function DocumentRow({ clientId, item, canUpload, canVerify }: { clientId: string; item: DocumentItem; canUpload: boolean; canVerify: boolean }) {
  const review = useReviewDocument(clientId);
  const [uploading, setUploading] = React.useState(false);
  const [reason, setReason] = React.useState<ReasonAction | null>(null);
  const [showHistory, setShowHistory] = React.useState(false);
  const status = DOCUMENT_STATUS[item.status];
  const Icon = STATUS_ICON[item.status];
  const latest = item.versions[0] ?? null;
  const usable = latest && !latest.rejectedAt ? latest : null;
  const older = item.versions.filter((version) => version !== usable);

  return (
    <li className="px-6 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-72 items-start gap-3">
          <span
            className={cn(
              "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/80",
              item.status === "VERIFIED" ? "text-emerald-600 dark:text-emerald-400" : item.status === "MISSING" ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground",
            )}
          >
            <Icon className="size-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
              {item.name}
              {item.alertWhenMissing && isOutstanding(item.status) && (
                <span title="Chased until received" className="text-amber-600 dark:text-amber-400">
                  <BellRing className="size-3.5" />
                  <span className="sr-only">Chased until received</span>
                </span>
              )}
              {item.isOther && <Badge variant="outline">Other</Badge>}
            </p>
            {(item.purpose || item.description) && <p className="text-xs text-muted-foreground">{[item.purpose, item.description].filter(Boolean).join(" · ")}</p>}
            {item.otherDetails && <p className="text-xs text-muted-foreground">Why: {item.otherDetails}</p>}
            {item.statusNote && (
              <p className={cn("text-xs", item.status === "NOT_REQUIRED" ? "text-muted-foreground" : "text-rose-700 dark:text-rose-400")}>{item.statusNote}</p>
            )}
            {usable && <FileLine clientId={clientId} version={usable} title={item.name} />}
            {item.status === "VERIFIED" && item.verifiedAt && (
              <p className="text-xs text-muted-foreground">
                Verified {shortDate(item.verifiedAt)}
                {item.verifiedBy ? ` by ${item.verifiedBy}` : ""}
              </p>
            )}
            {older.length > 0 && (
              <button type="button" onClick={() => setShowHistory((value) => !value)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                <History className="size-3" /> {showHistory ? "Hide" : "Show"} earlier files ({older.length})
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Badge variant={status.variant} title={status.hint}>
            {status.label}
          </Badge>
          {canVerify && item.status === "RECEIVED" && usable && (
            <Button size="sm" disabled={review.isPending} onClick={() => review.mutate({ documentId: item.id, review: { action: "verify" } })}>
              {review.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />} Verify
            </Button>
          )}
          {canUpload && item.status !== "VERIFIED" && (
            <Button size="sm" variant="outline" onClick={() => setUploading(true)}>
              <Upload className="size-3.5" /> {usable ? "Replace" : "Upload"}
            </Button>
          )}
          {canVerify && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${item.name}`} />}>
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {usable && item.status !== "VERIFIED" && (
                  <DropdownMenuItem onClick={() => setReason("reject")}>
                    <XCircle className="size-4" /> Reject file
                  </DropdownMenuItem>
                )}
                {item.status !== "MISSING" && item.status !== "VERIFIED" && (
                  <DropdownMenuItem onClick={() => setReason("missing")}>
                    <FileWarning className="size-4" /> Mark missing
                  </DropdownMenuItem>
                )}
                {item.status !== "NOT_REQUIRED" && (
                  <DropdownMenuItem onClick={() => setReason("not_required")}>
                    <CircleSlash className="size-4" /> Not required
                  </DropdownMenuItem>
                )}
                {(item.status === "VERIFIED" || item.status === "NOT_REQUIRED" || item.status === "MISSING") && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => review.mutate({ documentId: item.id, review: { action: "reopen" } })}>
                      <RotateCcw className="size-4" /> Reopen
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {showHistory && older.length > 0 && (
        <ul className="ml-12 mt-3 space-y-2 rounded-xl border border-border/70 bg-muted/30 p-3">
          {older.map((version) => (
            <li key={version.id} className="space-y-0.5">
              <FileLine clientId={clientId} version={version} title={`${item.name} (version ${version.versionNo})`} />
              {version.rejectedAt && (
                <p className="text-xs text-rose-700 dark:text-rose-400">
                  Rejected {shortDate(version.rejectedAt)}
                  {version.rejectedBy ? ` by ${version.rejectedBy}` : ""}
                  {version.rejectionReason ? `: ${version.rejectionReason}` : ""}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {uploading && <UploadDialog clientId={clientId} item={item} replacing={Boolean(usable)} onClose={() => setUploading(false)} />}
      {reason && <ReasonDialog clientId={clientId} item={item} action={reason} onClose={() => setReason(null)} />}
    </li>
  );
}

/** One file: name, size, who/when, and View (image popup / PDF in a new tab) + Download. */
function FileLine({ clientId, version, title }: { clientId: string; version: DocumentVersionItem; title: string }) {
  const [preview, setPreview] = React.useState(false);
  const url = documentFileUrl(clientId, version.id);
  const isImage = version.mimeType.startsWith("image/");

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <FileText className="size-3.5 shrink-0" />
      <span className="max-w-[16rem] truncate text-foreground" title={version.fileName}>
        {version.fileName}
      </span>
      <span>
        · {formatBytes(version.sizeBytes)} · v{version.versionNo} · {shortDate(version.uploadedAt)}
        {version.uploadedBy ? ` by ${version.uploadedBy}` : ""}
      </span>
      {isImage ? (
        <Button size="xs" variant="ghost" onClick={() => setPreview(true)}>
          <Eye className="size-3" /> View
        </Button>
      ) : (
        <Button size="xs" variant="ghost" nativeButton={false} render={<a href={url} target="_blank" rel="noopener noreferrer" />}>
          <Eye className="size-3" /> View
        </Button>
      )}
      <Button size="xs" variant="ghost" nativeButton={false} render={<a href={documentFileUrl(clientId, version.id, true)} />}>
        <Download className="size-3" /> Download
      </Button>
      {isImage && <ImagePreviewDialog open={preview} onOpenChange={setPreview} src={url} title={title} description={version.fileName} />}
    </div>
  );
}

function UploadDialog({ clientId, item, replacing, onClose }: { clientId: string; item: DocumentItem; replacing: boolean; onClose: () => void }) {
  const upload = useUploadDocument(clientId);
  const [files, setFiles] = React.useState<UploadedFile[]>([]);
  const [busy, setBusy] = React.useState(false);

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`${replacing ? "Replace" : "Upload"}: ${item.name}`}
      description={replacing ? "The current file stays in the history. Filing will check the new one." : "PDF or photo. Filing will check it."}
      icon={<Upload className="size-5" />}
      submitLabel="Save document"
      pending={upload.isPending}
      submitDisabled={files.length === 0 || busy}
      onSubmit={() => {
        const file = files[0];
        if (file) upload.mutate({ documentId: item.id, fileId: file.id }, { onSuccess: onClose });
      }}
    >
      <FileUpload purpose="APPLICATION_DOCUMENT" value={files} onChange={setFiles} onUploadingChange={setBusy} />
    </FormDialog>
  );
}

const REASON_COPY: Record<ReasonAction, { title: string; description: string; label: string; required: boolean; submit: string; placeholder: string }> = {
  reject: {
    title: "Reject this file",
    description: "Reception is told to collect a new one. The rejected file stays in the history.",
    label: "What is wrong? *",
    required: true,
    submit: "Reject file",
    placeholder: "e.g. Blurry, last page missing, expired",
  },
  missing: {
    title: "Mark as missing",
    description: "The student has not given it yet. If it is an alert document, the team keeps being reminded.",
    label: "Note (optional)",
    required: false,
    submit: "Mark missing",
    placeholder: "e.g. Student will bring it on Monday",
  },
  not_required: {
    title: "Not required",
    description: "This document is not needed for this application. It will not be chased.",
    label: "Why? *",
    required: true,
    submit: "Mark not required",
    placeholder: "e.g. Student has no work experience",
  },
};

function ReasonDialog({ clientId, item, action, onClose }: { clientId: string; item: DocumentItem; action: ReasonAction; onClose: () => void }) {
  const review = useReviewDocument(clientId);
  const [text, setText] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const copy = REASON_COPY[action];

  function submit() {
    const value = text.trim();
    if (copy.required && value.length < 3) return setError("Please write a short reason.");
    const body: ReviewDocumentInput =
      action === "reject" ? { action: "reject", reason: value } : action === "not_required" ? { action: "not_required", reason: value } : { action: "missing", reason: value };
    review.mutate({ documentId: item.id, review: body }, { onSuccess: onClose });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`${copy.title}: ${item.name}`}
      description={copy.description}
      icon={<FileWarning className="size-5" />}
      submitLabel={copy.submit}
      destructive={action === "reject"}
      pending={review.isPending}
      onSubmit={submit}
    >
      <div className="space-y-2">
        <Label htmlFor="document-reason">{copy.label}</Label>
        <Textarea id="document-reason" value={text} maxLength={300} rows={3} onChange={(event) => setText(event.target.value)} placeholder={copy.placeholder} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </FormDialog>
  );
}

function OtherDocumentDialog({ clientId, leadId, onClose }: { clientId: string; leadId: string; onClose: () => void }) {
  const add = useAddDocuments(clientId);
  const [name, setName] = React.useState("");
  const [why, setWhy] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  function submit() {
    if (name.trim().length < 2) return setError("Enter the document name.");
    if (why.trim().length < 5) return setError("Write what this document is and why it is needed.");
    add.mutate({ kind: "other", leadId, name: name.trim(), otherDetails: why.trim() }, { onSuccess: onClose });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Add another document"
      description="For a document that is not on the usual list for this visa type."
      icon={<Plus className="size-5" />}
      submitLabel="Add document"
      pending={add.isPending}
      onSubmit={submit}
    >
      <div className="space-y-2">
        <Label htmlFor="other-document-name">Document name *</Label>
        <Input id="other-document-name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="e.g. Gap year affidavit" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="other-document-why">What is it and why is it needed? *</Label>
        <Textarea id="other-document-why" value={why} maxLength={500} rows={3} onChange={(event) => setWhy(event.target.value)} placeholder="e.g. University asked to explain the 2-year gap after 12th" />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </FormDialog>
  );
}

function EmptyState({ icon: Icon, title, text, bare }: { icon: typeof FolderOpen; title: string; text: string; bare?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center gap-2 px-6 py-14 text-center", !bare && "mx-auto max-w-lg rounded-2xl border border-dashed")}>
      <span className="flex size-11 items-center justify-center rounded-xl border border-border/80 text-muted-foreground">
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
