import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { getStorage } from "@/lib/storage";
import { storageConfig } from "@/lib/storage/storage.config";
import { getDecryptedIntegrationCredentials } from "@/features/branch-integrations/services/branch-integration-service";
import { providerFetchBytes, providerFetchJson } from "@/features/integrations/core/http-client";
import { appSecretProof, graphVersion } from "@/features/integrations/providers/meta/graph-client";

/**
 * Inbound WhatsApp media (photos, voice notes, documents) is copied from Meta into our storage:
 * Meta deletes it ~30 days after receipt, and its download links need our token and expire.
 * Copied on first view and by the job tick (so it is kept even if nobody opened it).
 * Files are served only through the conversation media route (conversation access checked).
 */

// Stored as a StoredFile purpose that /api/files never serves (not an upload purpose).
export const INBOUND_MEDIA_PURPOSE = "WHATSAPP_INBOUND_MEDIA";
const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
// Meta keeps media ~30 days; do not keep trying after that.
const MIRROR_MAX_AGE_MS = 28 * 24 * 60 * 60 * 1000;

// Known types get a matching extension; anything else is stored as a generic binary.
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/aac": "aac",
  "audio/amr": "amr",
  "audio/mp4": "m4a",
  "video/mp4": "mp4",
  "video/3gpp": "3gp",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};

const mediaInfoSchema = z.object({ url: z.string().url().max(2000), mime_type: z.string().max(200).optional(), file_size: z.number().optional() });

export type MessageMedia = { driver: string; storageKey: string; mimeType: string; fileName: string; sizeBytes: number };

/** Returns the message's file from our storage, copying it from Meta first if needed. */
export async function ensureMessageMedia(messageId: string): Promise<MessageMedia | null> {
  const message = await prisma.conversationMessage.findUnique({
    where: { id: messageId },
    select: { storageKey: true, providerMediaId: true, endpointId: true, mimeType: true, fileName: true, type: true },
  });
  if (!message) return null;

  if (message.storageKey) return storedMedia(message.storageKey);
  if (!message.providerMediaId || !message.endpointId) return null;

  const { credentials, endpoint } = await getDecryptedIntegrationCredentials(message.endpointId);
  if (!credentials.accessToken) throw new Error("The WhatsApp integration has no access token.");
  const token = credentials.accessToken;

  // 1. Ask Meta where the file is (the id is validated; nothing from the payload builds the host).
  if (!/^\d{1,40}$/.test(message.providerMediaId)) throw new Error("Invalid media id.");
  const infoUrl = new URL(`https://graph.facebook.com/${graphVersion()}/${message.providerMediaId}`);
  infoUrl.searchParams.set("phone_number_id", endpoint.providerEndpointId);
  infoUrl.searchParams.set("appsecret_proof", appSecretProof(token));
  const info = mediaInfoSchema.parse(await providerFetchJson("graph", infoUrl, { headers: { Authorization: `Bearer ${token}` } }));
  if (info.file_size && info.file_size > MAX_MEDIA_BYTES) throw new Error("File is larger than 25 MB.");

  // 2. Download it (host must be on the allow-list; size capped).
  const { bytes } = await providerFetchBytes(new URL(info.url), { headers: { Authorization: `Bearer ${token}` }, maxBytes: MAX_MEDIA_BYTES });

  // 3. Store under a random name; the extension comes from a fixed list, never from the sender.
  const mimeType = normalizeMime(info.mime_type ?? message.mimeType);
  const extension = EXTENSIONS[mimeType] ?? "bin";
  const storedMime = EXTENSIONS[mimeType] ? mimeType : "application/octet-stream";
  const now = new Date();
  const storageKey = `whatsapp/inbound/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.${extension}`;
  const fileName = safeFileName(message.fileName, message.type.toLowerCase(), extension);

  const storage = getStorage();
  await storage.put(storageKey, bytes, storedMime);

  try {
    await prisma.storedFile.create({
      data: {
        driver: storageConfig.driver,
        storageKey,
        purpose: INBOUND_MEDIA_PURPOSE,
        originalName: fileName,
        mimeType: storedMime,
        sizeBytes: bytes.byteLength,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        attachedAt: now, // belongs to the message; never cleaned up as a temp upload
      },
    });

    // Only the first copy wins if two requests mirrored at the same time.
    const { count } = await prisma.conversationMessage.updateMany({
      where: { id: messageId, storageKey: null },
      data: { storageKey, mimeType: storedMime, fileName, failureReason: null },
    });
    if (count === 0) {
      await discardCopy(storageKey);
      const current = await prisma.conversationMessage.findUnique({ where: { id: messageId }, select: { storageKey: true } });
      return current?.storageKey ? storedMedia(current.storageKey) : null;
    }
  } catch (error) {
    await discardCopy(storageKey);
    throw error;
  }

  return { driver: storageConfig.driver, storageKey, mimeType: storedMime, fileName, sizeBytes: bytes.byteLength };
}

/** Job tick: copy recent inbound media nobody has opened yet. Returns how many were copied. */
export async function mirrorPendingInboundMedia(limit = 10): Promise<number> {
  const pending = await prisma.conversationMessage.findMany({
    where: {
      direction: "INBOUND",
      providerMediaId: { not: null },
      storageKey: null,
      // A previous failure is recorded here; it is retried on view, not every tick.
      failureReason: null,
      messageAt: { gte: new Date(Date.now() - MIRROR_MAX_AGE_MS) },
    },
    orderBy: { messageAt: "asc" },
    take: limit,
    select: { id: true },
  });

  let copied = 0;
  for (const { id } of pending) {
    try {
      if (await ensureMessageMedia(id)) copied += 1;
    } catch (error) {
      const reason = `Media could not be downloaded: ${error instanceof Error ? error.message : "unknown error"}`.slice(0, 300);
      await prisma.conversationMessage.update({ where: { id }, data: { failureReason: reason } }).catch(() => undefined);
    }
  }
  return copied;
}

async function storedMedia(storageKey: string): Promise<MessageMedia | null> {
  const file = await prisma.storedFile.findUnique({
    where: { storageKey },
    select: { driver: true, storageKey: true, mimeType: true, originalName: true, sizeBytes: true },
  });
  return file ? { driver: file.driver, storageKey: file.storageKey, mimeType: file.mimeType, fileName: file.originalName, sizeBytes: file.sizeBytes } : null;
}

async function discardCopy(storageKey: string) {
  await prisma.storedFile.deleteMany({ where: { storageKey } }).catch(() => undefined);
  await getStorage().delete(storageKey).catch(() => undefined);
}

function normalizeMime(value: string | null | undefined): string {
  // "audio/ogg; codecs=opus" -> "audio/ogg"
  return (value ?? "").split(";")[0].trim().toLowerCase();
}

function safeFileName(original: string | null, kind: string, extension: string): string {
  const stem = (original ?? "").split(/[\\/]/).pop()?.replace(/\.[^.]*$/, "").replace(/[\u0000-\u001f\u007f"<>]/g, "").trim().slice(0, 100);
  return `${stem || `whatsapp-${kind}`}.${extension}`;
}
