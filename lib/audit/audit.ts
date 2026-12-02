import "server-only";

import { headers } from "next/headers";

import type { Prisma } from "@/prisma/generated/prisma/client";

import { requestInfoFromHeaders, type AuditRequestInfo } from "./request-info";

/**
 * One audit row per change, written in the SAME transaction as the change (no change without its
 * record, no record without its change). Never put passwords, tokens or message bodies in metadata.
 *
 * Every row also gets (in metadata, read by the Activity page):
 * - branchId: the branch the change belongs to (for the header branch filter). Pass it when known;
 *   otherwise it is looked up from the record (lead, client, employee...), then the actor's primary
 *   branch. Pass `branchId: null` for organisation-wide changes (shown under "All branches" only).
 * - ip / userAgent: from the current request, when there is one (none for jobs and scripts).
 */
export type AuditInput = {
  actorId: string | null;
  action: string; // e.g. "LEAD_CALL_LOGGED"
  entityType: string; // e.g. "Lead"
  entityId: string;
  metadata?: Record<string, unknown>;
  branchId?: string | null;
};

type AuditDb = Prisma.TransactionClient;

export async function writeAudit(tx: AuditDb, input: AuditInput) {
  await tx.auditLog.create({ data: await auditData(tx, input) });
}

/**
 * The row to insert, for callers that batch writes (prisma.$transaction([...])) and so cannot
 * await inside the transaction: build it first, then add prisma.auditLog.create({ data }).
 */
export async function auditData(db: AuditDb, input: AuditInput): Promise<Prisma.AuditLogUncheckedCreateInput> {
  const [branchId, request] = await Promise.all([
    input.branchId !== undefined ? input.branchId : resolveAuditBranch(db, input),
    currentRequestInfo(),
  ]);
  const metadata = { ...input.metadata, ...request, ...(branchId ? { branchId } : {}) };
  return {
    actorId: input.actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: metadata as Prisma.InputJsonValue,
  };
}

async function currentRequestInfo(): Promise<AuditRequestInfo> {
  try {
    return requestInfoFromHeaders(await headers());
  } catch {
    return {}; // Not inside a request (job, script).
  }
}

/** The branch of the record, else the actor's primary branch. */
async function resolveAuditBranch(db: AuditDb, input: AuditInput): Promise<string | null> {
  const given = input.metadata?.branchId;
  if (typeof given === "string" && given) return given;

  const id = input.entityId;
  const fromRecord = await (async () => {
    switch (input.entityType) {
      case "Branch":
        return id;
      case "Lead":
        return (await db.lead.findUnique({ where: { id }, select: { branchId: true } }))?.branchId;
      case "Client":
        return (await db.client.findUnique({ where: { id }, select: { branchId: true } }))?.branchId;
      case "Application":
        return (await db.application.findUnique({ where: { id }, select: { branchId: true } }))?.branchId;
      case "User":
        return (await db.user.findUnique({ where: { id }, select: { branchId: true } }))?.branchId;
      case "InboundEvent":
        return (await db.inboundEvent.findUnique({ where: { id }, select: { branchId: true } }))?.branchId;
      case "BranchIntegrationEndpoint":
        return (await db.branchIntegrationEndpoint.findUnique({ where: { id }, select: { branchId: true } }))?.branchId;
      default:
        return null;
    }
  })();
  if (fromRecord) return fromRecord;

  if (!input.actorId) return null;
  return (await db.user.findUnique({ where: { id: input.actorId }, select: { branchId: true } }))?.branchId ?? null;
}
