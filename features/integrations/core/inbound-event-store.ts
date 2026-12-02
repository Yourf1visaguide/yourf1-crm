import "server-only";

import { prisma } from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/prisma/client";
import type { InboundEventStatus, IntegrationProvider } from "@/prisma/generated/prisma/enums";

import type { InboundEventDraft, StoredInboundEvent } from "./types";

// While one worker processes an event, others skip it for this long (crash-safe lease).
const LEASE_MS = 2 * 60 * 1000;

// Retry delays after each failed attempt; after the last one the event is FAILED.
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000, 3 * 60 * 60_000];
export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;

// Raw payloads (may contain phone/name) are removed after this many days.
const PAYLOAD_RETENTION_DAYS = 90;

/**
 * Stores verified events. Duplicates (same source + dedupeKey) are skipped by the unique index,
 * so a provider retry is a no-op. Returns the ids of newly stored events only.
 */
export async function saveInboundEvents(drafts: InboundEventDraft[]): Promise<string[]> {
  if (drafts.length === 0) return [];

  const created = await prisma.inboundEvent.createManyAndReturn({
    data: drafts.map((draft) => ({
      source: draft.source,
      dedupeKey: draft.dedupeKey,
      subjectId: draft.subjectId,
      eventType: draft.eventType,
      payload: draft.payload,
    })),
    skipDuplicates: true,
    select: { id: true },
  });

  return created.map((row) => row.id);
}

/**
 * Atomically takes an event for processing. Returns null when another worker holds it,
 * it is not due yet, or it is already finished.
 */
export async function claimInboundEvent(id: string): Promise<StoredInboundEvent | null> {
  const now = new Date();

  const { count } = await prisma.inboundEvent.updateMany({
    where: {
      id,
      status: "RECEIVED",
      OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
    },
    data: {
      attempts: { increment: 1 },
      nextAttemptAt: new Date(now.getTime() + LEASE_MS),
    },
  });

  if (count !== 1) return null;

  return prisma.inboundEvent.findUnique({
    where: { id },
    select: { id: true, source: true, eventType: true, subjectId: true, payload: true, attempts: true },
  });
}

/** Final result of processing. */
export async function completeInboundEvent(
  id: string,
  result: {
    status: Exclude<InboundEventStatus, "RECEIVED" | "FAILED">;
    provider?: IntegrationProvider | null;
    endpointId?: string | null;
    branchId?: string | null;
    leadId?: string | null;
    messageId?: string | null;
    note?: string | null;
  },
) {
  await prisma.inboundEvent.update({
    where: { id },
    data: {
      status: result.status,
      provider: result.provider,
      endpointId: result.endpointId,
      branchId: result.branchId,
      leadId: result.leadId,
      messageId: result.messageId,
      lastError: result.note ? truncate(result.note) : null,
      nextAttemptAt: null,
      processedAt: new Date(),
    },
  });
}

/** Removes an event that must leave no trace (e.g. IVR call from a known number). */
export async function discardInboundEvent(id: string) {
  await prisma.inboundEvent.delete({ where: { id } });
}

/** Temporary failure: retry later with backoff, or give up (FAILED) after the last attempt. */
export async function failInboundEvent(id: string, attempts: number, error: string, permanent: boolean) {
  const giveUp = permanent || attempts >= MAX_ATTEMPTS;
  const delay = RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)];

  await prisma.inboundEvent.update({
    where: { id },
    data: giveUp
      ? { status: "FAILED", lastError: truncate(error), nextAttemptAt: null, processedAt: new Date() }
      : { lastError: truncate(error), nextAttemptAt: new Date(Date.now() + delay) },
  });
}

/** Admin "reprocess": put a FAILED/UNROUTED event back in the queue with fresh attempts. */
export async function requeueInboundEvent(id: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<boolean> {
  const { count } = await db.inboundEvent.updateMany({
    // A purged event has no payload left to process.
    where: { id, status: { in: ["FAILED", "UNROUTED"] }, payloadPurgedAt: null },
    data: { status: "RECEIVED", attempts: 0, nextAttemptAt: null, lastError: null, processedAt: null },
  });
  return count === 1;
}

/** Events waiting to be processed (new, retry due, or lease expired). Oldest first. */
export async function findDueInboundEventIds(limit: number): Promise<string[]> {
  const rows = await prisma.inboundEvent.findMany({
    where: {
      status: "RECEIVED",
      OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: new Date() } }],
    },
    orderBy: { receivedAt: "asc" },
    take: limit,
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

/** Removes raw payloads older than the retention period (the event row itself stays). */
export async function purgeOldInboundPayloads(): Promise<number> {
  const cutoff = new Date(Date.now() - PAYLOAD_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const { count } = await prisma.inboundEvent.updateMany({
    where: { receivedAt: { lt: cutoff }, payloadPurgedAt: null },
    // DbNull = SQL NULL (JsonNull would store the JSON value `null`).
    data: { payload: Prisma.DbNull, payloadPurgedAt: new Date() },
  });
  return count;
}

function truncate(value: string, max = 500): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}
