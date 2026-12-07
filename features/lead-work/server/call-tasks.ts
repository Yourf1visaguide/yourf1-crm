import "server-only";

import type { Prisma } from "@/prisma/generated/prisma/client";
import type { ROLES } from "@/prisma/generated/prisma/enums";
import { ApiError } from "@/lib/api-error";
import { isAdmin } from "@/lib/auth/admin-guard";
import { attachStoredFile } from "@/lib/uploads/upload-service";
import { istDay, previousShiftStart, shiftStart } from "@/lib/work-time/calendar";
import { loadWorkTime } from "@/lib/work-time/working-hours";

/**
 * Telecalling call tasks: a call back she promised (LEAD_CALLBACK) and a call to confirm a visit
 * (VISIT_CONFIRMATION). They show in the due-call bar until the call is logged, and are escalated
 * to Reception/Admin when not handled in time (see call-task-jobs.ts).
 *
 * Everything here runs inside the caller's transaction (the lead action that caused it).
 */

type Tx = Prisma.TransactionClient;

export const CALL_TASK_TYPES = ["LEAD_CALLBACK", "VISIT_CONFIRMATION"] as const;
export type CallTaskType = (typeof CALL_TASK_TYPES)[number];

const OPEN = ["OPEN", "IN_PROGRESS"] as const;

// A confirmation call closer than this to the visit is pointless (she has just spoken to them).
const MIN_CONFIRM_LEAD_MS = 30 * 60_000;

type LeadRef = { id: string; branchId: string | null };

/** Notifications of these tasks ("due", "escalated") carry the key call-task:<id>:… */
export const callTaskKey = (taskId: string, kind: "due" | "escalated") => `call-task:${taskId}:${kind}`;

/** Closes open call tasks (done or no longer needed) and clears their notifications. */
export async function closeCallTasks(
  tx: Tx,
  filter: { leadId: string; types?: readonly CallTaskType[]; visitId?: string; taskId?: string },
  outcome: "COMPLETED" | "CANCELLED",
) {
  const tasks = await tx.task.findMany({
    where: {
      leadId: filter.leadId,
      type: { in: [...(filter.types ?? CALL_TASK_TYPES)] },
      status: { in: [...OPEN] },
      ...(filter.visitId ? { visitId: filter.visitId } : {}),
      ...(filter.taskId ? { id: filter.taskId } : {}),
    },
    select: { id: true },
  });
  if (tasks.length === 0) return 0;

  const now = new Date();
  const ids = tasks.map((task) => task.id);
  await tx.task.updateMany({
    where: { id: { in: ids } },
    data: outcome === "COMPLETED" ? { status: "COMPLETED", completedAt: now } : { status: "CANCELLED", cancelledAt: now },
  });
  await tx.notification.updateMany({
    where: { OR: ids.map((id) => ({ dedupeKey: { startsWith: `call-task:${id}:` } })), archivedAt: null },
    data: { readAt: now, archivedAt: now, resolvedAt: now },
  });
  return ids.length;
}

/**
 * A call made to clear a due alert: checks the alert (open, this lead, assigned to this person or
 * an admin) and attaches the screenshot of the phone's call log. "Reused" = the exact same image
 * file (same SHA-256 fingerprint, saved on every upload) was already proof for another call; a new
 * screenshot of a similar screen always has a different fingerprint, so it is never flagged.
 */
export async function alertCallProof(
  tx: Tx,
  input: { leadId: string; actor: { id: string; roles: readonly ROLES[] }; taskId?: string; proofFileId?: string },
) {
  let taskId: string | null = null;
  if (input.taskId) {
    const task = await tx.task.findFirst({
      where: { id: input.taskId, leadId: input.leadId, type: { in: [...CALL_TASK_TYPES] }, status: { in: [...OPEN] } },
      select: { id: true, assigneeId: true },
    });
    if (!task) throw new ApiError("BAD_REQUEST", "This call alert is no longer open. Refresh the page.", 400);
    if (task.assigneeId !== input.actor.id && !isAdmin(input.actor.roles)) throw new ApiError("FORBIDDEN", "This call alert is not yours.", 403);
    taskId = task.id;
  }

  let proofFileId: string | null = null;
  let proofReused = false;
  if (input.proofFileId) {
    await attachStoredFile(tx, { fileId: input.proofFileId, purpose: "CALL_PROOF", actorId: input.actor.id });
    const file = await tx.storedFile.findUniqueOrThrow({ where: { id: input.proofFileId }, select: { sha256: true } });
    const sameImage = await tx.storedFile.count({
      where: { purpose: "CALL_PROOF", sha256: file.sha256, id: { not: input.proofFileId }, attachedAt: { not: null } },
    });
    proofFileId = input.proofFileId;
    proofReused = sameImage > 0;
  }
  return { taskId, proofFileId, proofReused };
}

/** The lead's telecaller changed: their open call tasks move with the lead. */
export async function reassignCallTasks(tx: Tx, leadId: string, toUserId: string) {
  await tx.task.updateMany({
    where: { leadId, type: { in: [...CALL_TASK_TYPES] }, status: { in: [...OPEN] } },
    data: { assigneeId: toUserId, snoozedUntil: null, snoozeCount: 0 },
  });
}

/** A call back at the time she picked (replaces any open call back for this lead). */
export async function createCallback(
  tx: Tx,
  input: { lead: LeadRef; assigneeId: string; dueAt: Date; createdById: string | null; clientName: string; note?: string | null; visitId?: string | null; missedVisit?: boolean },
) {
  if (!input.lead.branchId) return null; // tasks belong to a branch
  return tx.task.create({
    data: {
      type: "LEAD_CALLBACK",
      priority: "HIGH",
      title: input.missedVisit ? `Visit missed: call ${input.clientName} to reschedule` : `Call back ${input.clientName}`,
      description: input.note ?? null,
      assigneeId: input.assigneeId,
      createdById: input.createdById,
      dueAt: input.dueAt,
      entityType: "Lead",
      entityId: input.lead.id,
      leadId: input.lead.id,
      visitId: input.visitId ?? null,
      branchId: input.lead.branchId,
    },
    select: { id: true, dueAt: true },
  });
}

/**
 * When the confirmation call becomes due: the start of the telecaller's last working day before
 * the visit; if that has passed, the start of her shift on the visit day; if that is too close to
 * the visit (or passed too), no confirmation task (she has just arranged it).
 */
export async function confirmationDueAt(assigneeId: string, promisedAt: Date, now = new Date()): Promise<Date | null> {
  const visitDay = istDay(promisedAt);
  const work = await loadWorkTime([assigneeId], istDay(new Date(promisedAt.getTime() - 21 * 86_400_000)));
  const person = work.person(assigneeId);
  const defaults = work.defaultsFor(assigneeId);
  const latest = promisedAt.getTime() - MIN_CONFIRM_LEAD_MS;
  const candidates = [previousShiftStart(person, visitDay, defaults), shiftStart(person, visitDay, defaults)];
  return candidates.find((at): at is Date => Boolean(at && at.getTime() > now.getTime() && at.getTime() <= latest)) ?? null;
}

/** "Confirm visit" task for a newly scheduled / rescheduled visit (replaces the old one). */
export async function createVisitConfirmation(
  tx: Tx,
  input: { lead: LeadRef; visit: { id: string; promisedAt: Date }; assigneeId: string; createdById: string | null; clientName: string },
) {
  await closeCallTasks(tx, { leadId: input.lead.id, types: ["VISIT_CONFIRMATION"] }, "CANCELLED");
  if (!input.lead.branchId) return null;
  const dueAt = await confirmationDueAt(input.assigneeId, input.visit.promisedAt);
  if (!dueAt) return null;
  return tx.task.create({
    data: {
      type: "VISIT_CONFIRMATION",
      priority: "HIGH",
      title: `Confirm visit: ${input.clientName}`,
      assigneeId: input.assigneeId,
      createdById: input.createdById,
      dueAt,
      entityType: "Lead",
      entityId: input.lead.id,
      leadId: input.lead.id,
      visitId: input.visit.id,
      branchId: input.lead.branchId,
    },
    select: { id: true, dueAt: true },
  });
}
