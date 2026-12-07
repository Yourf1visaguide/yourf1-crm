// Shared by the upload component (client) and the upload API (server).
// To support a new kind of upload, add one entry here.

import { PERMISSIONS, type Permission } from "@/lib/auth/permissions";

export type UploadPurposeConfig = {
  label: string;
  /** Storage folder; files are saved as <folder>/<yyyy>/<mm>/<random>.<ext>. */
  folder: string;
  /** Allowed real MIME types -> extensions (react-dropzone "accept" format). */
  accept: Record<string, string[]>;
  maxSizeBytes: number;
  maxFiles: number;
  /** Permission needed to upload for this purpose. */
  uploadPermission: Permission;
  /** Permission needed to view; null = any signed-in user. */
  viewPermission: Permission | null;
  /**
   * true = /api/files serves it only as the uploader's preview before it is saved. Once
   * attached, a feature route with its own access checks serves it (e.g. conversation media).
   */
  previewOnly?: boolean;
};

const MB = 1024 * 1024;

export const UPLOAD_PURPOSES = {
  BRANCH_LETTERHEAD: {
    label: "Branch letterhead",
    folder: "branches/letterheads",
    accept: { "image/png": [".png"], "image/jpeg": [".jpg", ".jpeg"] },
    maxSizeBytes: 2 * MB,
    maxFiles: 1,
    uploadPermission: PERMISSIONS.BRANCH_UPDATE,
    viewPermission: null,
  },
  // Files staff attach in the WhatsApp inbox (WhatsApp limits: image 5 MB, documents larger).
  // After sending, shown ONLY through the conversation media route, which checks the
  // conversation's branch and assignment (/api/files would not).
  WHATSAPP_ATTACHMENT: {
    label: "WhatsApp attachment",
    folder: "whatsapp/outbound",
    accept: { "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "application/pdf": [".pdf"] },
    maxSizeBytes: 16 * MB,
    maxFiles: 1,
    uploadPermission: PERMISSIONS.CONVERSATION_REPLY,
    viewPermission: PERMISSIONS.CONVERSATION_REPLY,
    previewOnly: true,
  },
  // Application checklist documents (passport, marksheets, bank statements…). After saving they are
  // served only by /api/clients/[id]/documents/files/[versionId] (profile + document access).
  APPLICATION_DOCUMENT: {
    label: "Application document",
    folder: "applications/documents",
    accept: { "application/pdf": [".pdf"], "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] },
    maxSizeBytes: 15 * MB,
    maxFiles: 1,
    uploadPermission: PERMISSIONS.DOCUMENT_UPLOAD,
    viewPermission: PERMISSIONS.DOCUMENT_READ,
    previewOnly: true,
  },
  // Staff chat: a photo or PDF in a message. After sending, served only by
  // /api/chat/files/[messageId] to the two people in that conversation.
  CHAT_FILE: {
    label: "Chat attachment",
    folder: "chat/files",
    accept: { "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"], "application/pdf": [".pdf"] },
    maxSizeBytes: 10 * MB,
    maxFiles: 1,
    uploadPermission: PERMISSIONS.CHAT_USE,
    viewPermission: PERMISSIONS.CHAT_USE,
    previewOnly: true,
  },
  // Screenshot of the phone's call log, proving a due call was made. After saving it is shown only
  // through /api/call-performance/proofs/[callId] (the telecaller who made the call, or Admin).
  CALL_PROOF: {
    label: "Call screenshot",
    folder: "calls/proofs",
    accept: { "image/png": [".png"], "image/jpeg": [".jpg", ".jpeg"], "image/webp": [".webp"] },
    maxSizeBytes: 5 * MB,
    maxFiles: 1,
    uploadPermission: PERMISSIONS.LEAD_UPDATE,
    viewPermission: PERMISSIONS.LEAD_UPDATE,
    previewOnly: true,
  },
} as const satisfies Record<string, UploadPurposeConfig>;

export type UploadPurpose = keyof typeof UPLOAD_PURPOSES;

export function isUploadPurpose(value: unknown): value is UploadPurpose {
  return typeof value === "string" && Object.hasOwn(UPLOAD_PURPOSES, value);
}

export function getUploadPurpose(purpose: UploadPurpose): UploadPurposeConfig {
  return UPLOAD_PURPOSES[purpose];
}

/** What the API returns for an uploaded file (no storage key or driver). */
export type UploadedFile = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  /** Authenticated URL served by /api/files/[id]. */
  url: string;
};

export function fileUrl(fileId: string): string {
  return `/api/files/${fileId}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / MB).toFixed(bytes % MB === 0 ? 0 : 1)} MB`;
}

/** e.g. "PNG or JPG" for the dropzone hint. */
export function describeAccept(accept: Record<string, readonly string[]>): string {
  const names = [...new Set(Object.values(accept).map((extensions) => extensions[0].replace(".", "").toUpperCase()))];
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : (names[0] ?? "");
}
