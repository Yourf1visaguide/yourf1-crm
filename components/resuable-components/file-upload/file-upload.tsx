"use client";

import * as React from "react";
import Image from "next/image";
import { useDropzone, type FileError, type FileRejection } from "react-dropzone";
import { CloudUpload, FileText, RotateCw, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  describeAccept,
  formatBytes,
  getUploadPurpose,
  type UploadPurpose,
  type UploadedFile,
} from "@/lib/uploads/upload-purposes";

import { UploadAbortedError, uploadFile } from "./upload-file";

type PendingUpload = {
  localId: string;
  file: File;
  previewUrl: string | null;
  progress: number;
  status: "uploading" | "error";
  error?: string;
  abort?: () => void;
};

export type FileUploadProps = {
  /** Decides folder, allowed types, size and count (lib/uploads/upload-purposes.ts). */
  purpose: UploadPurpose;
  /** Files already uploaded (saved on the record, or uploaded in this form). */
  value: UploadedFile[];
  onChange: (files: UploadedFile[]) => void;
  /** Can only lower the purpose's limit. */
  maxFiles?: number;
  disabled?: boolean;
  /** Lets a form block "Save" while an upload is still running. */
  onUploadingChange?: (isUploading: boolean) => void;
  className?: string;
};

/**
 * Drag & drop upload. Files go to /api/uploads immediately; the form then saves
 * the returned file ids with its record.
 */
export function FileUpload({
  purpose,
  value,
  onChange,
  maxFiles: maxFilesProp,
  disabled = false,
  onUploadingChange,
  className,
}: FileUploadProps) {
  const rules = getUploadPurpose(purpose);
  const maxFiles = Math.max(1, Math.min(maxFilesProp ?? rules.maxFiles, rules.maxFiles));
  const isSingle = maxFiles === 1;

  const [pending, setPending] = React.useState<PendingUpload[]>([]);
  const [errors, setErrors] = React.useState<string[]>([]);

  // Latest values for async upload callbacks.
  const valueRef = React.useRef(value);
  const pendingRef = React.useRef(pending);
  // Uploaded here and not saved yet: safe to delete from the server on remove.
  const sessionUploadIds = React.useRef(new Set<string>());

  React.useEffect(() => {
    valueRef.current = value;
  }, [value]);

  React.useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  const isUploading = pending.some((item) => item.status === "uploading");

  React.useEffect(() => {
    onUploadingChange?.(isUploading);
  }, [isUploading, onUploadingChange]);

  // Leaving the form: stop uploads and free image previews.
  React.useEffect(
    () => () => {
      for (const item of pendingRef.current) {
        item.abort?.();
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    },
    [],
  );

  function emit(next: UploadedFile[]) {
    valueRef.current = next;
    onChange(next);
  }

  function discardFromServer(fileId: string) {
    if (!sessionUploadIds.current.has(fileId)) return;
    sessionUploadIds.current.delete(fileId);
    void fetch(`/api/files/${fileId}`, { method: "DELETE" }).catch(() => {});
  }

  function updatePending(localId: string, patch: Partial<PendingUpload>) {
    setPending((items) =>
      items.map((item) => (item.localId === localId ? { ...item, ...patch } : item)),
    );
  }

  function dropPending(localId: string) {
    const item = pendingRef.current.find((entry) => entry.localId === localId);
    item?.abort?.();
    if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
    setPending((items) => items.filter((entry) => entry.localId !== localId));
  }

  function startUpload(localId: string, file: File) {
    const { promise, abort } = uploadFile(purpose, file, (progress) =>
      updatePending(localId, { progress }),
    );

    updatePending(localId, { status: "uploading", progress: 0, error: undefined, abort });

    promise
      .then((uploaded) => {
        sessionUploadIds.current.add(uploaded.id);
        dropPending(localId);

        if (isSingle) {
          const previous = valueRef.current;
          emit([uploaded]);
          previous.forEach((file) => discardFromServer(file.id));
        } else {
          emit([...valueRef.current, uploaded]);
        }
      })
      .catch((error: unknown) => {
        if (error instanceof UploadAbortedError) return;
        updatePending(localId, {
          status: "error",
          abort: undefined,
          error: error instanceof Error ? error.message : "Upload failed.",
        });
      });
  }

  function addFiles(files: File[]) {
    const items: PendingUpload[] = files.map((file) => ({
      localId: crypto.randomUUID(),
      file,
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
      progress: 0,
      status: "uploading",
    }));

    setPending((current) => [...current, ...items]);
    items.forEach((item) => startUpload(item.localId, item.file));
  }

  function handleDrop(accepted: File[], rejections: FileRejection[]) {
    const messages = [...new Set(rejections.flatMap((rejection) => rejection.errors.map((error) => error.message)))];

    if (isSingle) {
      if (accepted[0]) {
        // A new file replaces whatever is in progress.
        pendingRef.current.forEach((item) => dropPending(item.localId));
        addFiles([accepted[0]]);
      }
    } else {
      const slots = maxFiles - valueRef.current.length - pendingRef.current.length;
      const toUpload = accepted.slice(0, Math.max(0, slots));
      if (accepted.length > toUpload.length) {
        messages.push(`You can upload up to ${maxFiles} files.`);
      }
      addFiles(toUpload);
    }

    setErrors(messages);
  }

  function removeUploaded(fileId: string) {
    emit(valueRef.current.filter((file) => file.id !== fileId));
    discardFromServer(fileId);
  }

  function getErrorMessage(error: FileError, file: File): string {
    switch (error.code) {
      case "file-invalid-type":
        return `${file.name}: only ${describeAccept(rules.accept)} files are allowed.`;
      case "file-too-large":
        return `${file.name} is larger than ${formatBytes(rules.maxSizeBytes)}.`;
      case "too-many-files":
        return isSingle ? "Only one file can be uploaded." : `You can upload up to ${maxFiles} files.`;
      default:
        return error.message;
    }
  }

  const slotsLeft = maxFiles - value.length - pending.length;
  const canAdd = isSingle || slotsLeft > 0;
  const hasFiles = value.length + pending.length > 0;

  const { getRootProps, getInputProps, isDragActive, isDragReject } = useDropzone({
    onDrop: handleDrop,
    accept: rules.accept,
    maxSize: rules.maxSizeBytes,
    multiple: !isSingle,
    disabled: disabled || !canAdd,
    getErrorMessage,
  });

  const hint = [
    describeAccept(rules.accept),
    `up to ${formatBytes(rules.maxSizeBytes)}`,
    isSingle ? null : `max ${maxFiles} files`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={cn("space-y-3", className)}>
      {canAdd && (
        <div
          {...getRootProps({
            "aria-label": `Upload ${rules.label.toLowerCase()}`,
            className: cn(
              "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 text-center outline-none transition-colors",
              "border-foreground/20 bg-muted/30 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring",
              hasFiles ? "py-4" : "py-8",
              isDragActive && "border-primary bg-primary/5",
              isDragReject && "border-destructive bg-destructive/5",
              disabled && "cursor-not-allowed opacity-60 hover:bg-muted/30",
            ),
          })}
        >
          <input {...getInputProps()} />
          <CloudUpload className={cn("size-6 text-muted-foreground", isDragActive && "text-primary")} />
          <p className="text-sm text-foreground">
            {isDragActive
              ? isDragReject
                ? "This file is not allowed"
                : "Drop to upload"
              : (
                <>
                  Drag & drop or <span className="font-medium text-primary">browse</span>
                  {isSingle && hasFiles ? " to replace" : ""}
                </>
              )}
          </p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      )}

      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 text-sm text-destructive">
          {errors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}

      {hasFiles && (
        <ul className="space-y-2">
          {value.map((file) => (
            <FileRow
              key={file.id}
              name={file.name}
              sizeBytes={file.sizeBytes}
              previewUrl={file.mimeType.startsWith("image/") ? file.url : null}
              href={file.url}
              onRemove={disabled ? undefined : () => removeUploaded(file.id)}
            />
          ))}

          {pending.map((item) => (
            <FileRow
              key={item.localId}
              name={item.file.name}
              sizeBytes={item.file.size}
              previewUrl={item.previewUrl}
              progress={item.status === "uploading" ? item.progress : undefined}
              error={item.error}
              onRetry={item.status === "error" ? () => startUpload(item.localId, item.file) : undefined}
              onRemove={() => dropPending(item.localId)}
              removeLabel={item.status === "uploading" ? "Cancel upload" : "Remove"}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function FileRow({
  name,
  sizeBytes,
  previewUrl,
  href,
  progress,
  error,
  onRetry,
  onRemove,
  removeLabel = "Remove",
}: {
  name: string;
  sizeBytes: number;
  previewUrl: string | null;
  href?: string;
  progress?: number;
  error?: string;
  onRetry?: () => void;
  onRemove?: () => void;
  removeLabel?: string;
}) {
  return (
    <li
      className={cn(
        "flex items-center gap-3 rounded-lg border bg-card p-2.5",
        error && "border-destructive/40",
      )}
    >
      <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
        {previewUrl ? (
          // Served by an authenticated route, so the image optimizer is skipped.
          <Image src={previewUrl} alt="" width={44} height={44} unoptimized className="size-full object-cover" />
        ) : (
          <FileText className="size-5 text-muted-foreground" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="block truncate text-sm font-medium hover:underline">
            {name}
          </a>
        ) : (
          <p className="truncate text-sm font-medium">{name}</p>
        )}

        {error ? (
          <p className="truncate text-xs text-destructive">{error}</p>
        ) : progress !== undefined ? (
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-label={`Uploading ${name}`}
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{formatBytes(sizeBytes)}</p>
        )}
      </div>

      {onRetry && (
        <Button type="button" variant="ghost" size="icon" onClick={onRetry} aria-label="Retry upload">
          <RotateCw className="size-4" />
        </Button>
      )}

      {onRemove && (
        <Button type="button" variant="ghost" size="icon" onClick={onRemove} aria-label={removeLabel}>
          <X className="size-4" />
        </Button>
      )}
    </li>
  );
}
