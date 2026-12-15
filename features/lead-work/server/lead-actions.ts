import "server-only";

import type { Prisma } from "@/prisma/generated/prisma/client";
import type {
  ApplicationType,
  LeadAssignmentType,
  LeadCallOutcome,
  LeadRejectionReason,
  LeadStatus,
  LeadVisitEventType,
  LeadVisitStatus,
} from "@/prisma/generated/prisma/enums";

import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { isAdmin } from "@/lib/auth/admin-guard";
import { assertBranchWritable, assertCanAccessBranch, getAccessibleBranchIds, hasPermission } from "@/lib/auth/branch-access";
import type { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/require-permission";
import { notify, notificationTransaction } from "@/lib/notifications/notify";
import { leadProfileLink } from "@/features/client-profile/links";
import { ensureChecklist } from "@/features/documents/server/checklist";
import { generateRecordCode } from "@/lib/record-code";

import type { LeadActionInput } from "../schemas";
import {
  APPLICATION_STATUS_LABEL,
  CALL_OUTCOMES,
  CALLBACK_TIME_OUTCOMES,
  CLOSED_LEAD_STATUSES,
  COUNSELLING_PHASE,
  MAX_CALLBACK_DAYS_AHEAD,
  OPEN_VISIT_STATUSES,
  REJECTION_REASONS,
  TELECALLING_PHASE,
} from "../views";
import { alertCallProof, closeCallTasks, createCallback, createVisitConfirmation, reassignCallTasks } from "./call-tasks";

type Tx = Prisma.TransactionClient;
type Actor = Awaited<ReturnType<typeof requirePermission>>;
type Lead = Awaited<ReturnType<typeof loadLead>>;

// Base permission per action; the section/assignment checks below come on top.
const ACTION_PERMISSION: Record<LeadActionInput["type"], Permission> = {
  log_call: "LEAD_UPDATE",
  schedule_visit: "LEAD_UPDATE",
  update_visit: "LEAD_UPDATE",
  assign: "LEAD_ASSIGN",
  counselling_status: "LEAD_UPDATE",
  reject: "LEAD_UPDATE",
  convert: "LEAD_CONVERT",
  application_status: "APPLICATION_UPDATE",
};

const MAX_VISIT_DAYS_AHEAD = 90;
const STILL_IN_COUNSELLING = "Still in counselling";

/**
 * Runs one action on a lead. Everything (status, history, audit, notifications) happens in ONE
 * transaction with the lead row locked, so two people acting at once cannot both win.
 */
export async function runLeadAction(leadId: string, input: LeadActionInput) {
  const actor = await requirePermission(ACTION_PERMISSION[input.type]);

  return notificationTransaction(async (tx) => {
    // Lock the lead row until this transaction ends.
    await tx.$queryRaw`SELECT id FROM "Lead" WHERE id = ${leadId} FOR UPDATE`;
    const lead = await loadLead(tx, leadId);

    // Branch: the user must work in the lead's branch, and the branch must be active.
    if (lead.branchId) {
      assertCanAccessBranch(actor, lead.branchId);
      await assertBranchWritable(lead.branchId, tx);
    } else if (!isAdmin(actor.roles)) {
      throw new ApiError("FORBIDDEN", "This lead has no branch yet. Ask an administrator.", 403);
    }

    switch (input.type) {
      case "log_call":
        return logCall(tx, actor, lead, input);
      case "schedule_visit":
        return scheduleVisit(tx, actor, lead, input);
      case "update_visit":
        return updateVisit(tx, actor, lead, input);
      case "assign":
        return assignLead(tx, actor, lead, input);
      case "counselling_status":
        return counsellingStatus(tx, actor, lead, input);
      case "reject":
        return rejectLead(tx, actor, lead, input);
      case "convert":
        return convertLead(tx, actor, lead, input);
      case "application_status":
        return applicationStatus(tx, actor, lead, input);
    }
  });
}

// ------------------------------------------------------------------------------------- loading

async function loadLead(tx: Tx, leadId: string) {
  const lead = await tx.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      leadCode: true,
      status: true,
      branchId: true,
      branch: { select: { name: true } },
      client: { select: { id: true, givenName: true, surname: true } },
      assignments: { where: { endedAt: null }, select: { id: true, type: true, assignedToId: true, assignedTo: { select: { name: true } } } },
      originatedApplication: { select: { id: true, status: true, submittedAt: true, visaStampedAt: true } },
      registration: { select: { id: true } },
    },
  });
  if (!lead) throw new ApiError("NOT_FOUND", "Lead not found.", 404);
  return lead;
}

function studentName(lead: Lead) {
  return [lead.client.givenName, lead.client.surname].map((part) => part?.trim()).filter(Boolean).join(" ") || "A lead";
}

function context(lead: Lead) {
  return { studentName: studentName(lead), leadCode: lead.leadCode, branchName: lead.branch?.name ?? null };
}

function clean(value?: string | null) {
  const text = value?.trim();
  return text ? text : null;
}

function activeAssignment(lead: Lead, type: LeadAssignmentType) {
  return lead.assignments.find((assignment) => assignment.type === type) ?? null;
}

/** Telecaller / counsellor actions: only the person the lead is assigned to (or an admin). */
function requireWorker(actor: Actor, lead: Lead, type: LeadAssignmentType) {
  if (isAdmin(actor.roles)) return;
  const section: Permission = type === "TELECALLING" ? "TELECALLING_READ" : "COUNSELLING_READ";
  if (!hasPermission(actor.roles, section) || activeAssignment(lead, type)?.assignedToId !== actor.id) {
    throw new ApiError("FORBIDDEN", "This lead is not assigned to you.", 403);
  }
}

/** Every status change is kept in LeadStatusHistory (shown on the lead profile). */
async function setStatus(
  tx: Tx,
  lead: Lead,
  toStatus: LeadStatus,
  actorId: string,
  reason: string | null,
  rejectionReason: LeadRejectionReason | null = null,
) {
  if (lead.status === toStatus && !rejectionReason) return;
  await tx.lead.update({
    where: { id: lead.id },
    // Leaving REJECTED clears the old reason.
    data: { status: toStatus, rejectionReason: toStatus === "REJECTED" ? rejectionReason : null },
  });
  await tx.leadStatusHistory.create({
    data: { leadId: lead.id, fromStatus: lead.status, toStatus, changedById: actorId, source: "USER", reason: reason?.slice(0, 500) },
  });
}

/** Visit reminders carry "visit-reminder:<visitId>:…" keys; clear them when the visit is off. */
async function clearVisitReminders(tx: Tx, visitId: string) {
  const now = new Date();
  await tx.notification.updateMany({
    where: { dedupeKey: { startsWith: `visit-reminder:${visitId}:` }, archivedAt: null },
    data: { readAt: now, archivedAt: now, resolvedAt: now },
  });
}

// ------------------------------------------------------------------------------------- telecalling

/**
 * A visit action done from a due alert is itself a call: record it (with the screenshot) so it
 * counts in Call performance. Nothing is recorded for a visit change made without an alert.
 */
async function recordAlertCall(
  tx: Tx,
  actor: Actor,
  lead: Lead,
  input: { taskId?: string; proofFileId?: string },
  outcome: LeadCallOutcome,
  note: string | null,
) {
  if (!input.taskId && !input.proofFileId) return null;
  const proof = await alertCallProof(tx, { leadId: lead.id, actor, taskId: input.taskId, proofFileId: input.proofFileId });
  await tx.leadCallAttempt.create({ data: { leadId: lead.id, attemptedById: actor.id, outcome, notes: note, ...proof } });
  return proof;
}

/** Converted / rejected leads are closed: their calls, visits and telecaller no longer change. */
function assertOpen(lead: Lead) {
  if (CLOSED_LEAD_STATUSES.includes(lead.status)) {
    const why = lead.status === "CONVERTED" ? "converted" : "rejected";
    throw new ApiError("BAD_REQUEST", `This lead is already ${why} and closed. For a returning client, use "Start new lead" on the profile.`, 400);
  }
}

async function logCall(tx: Tx, actor: Actor, lead: Lead, input: Extract<LeadActionInput, { type: "log_call" }>) {
  requireWorker(actor, lead, "TELECALLING");
  assertOpen(lead);
  const outcome = CALL_OUTCOMES.find((item) => item.value === input.outcome);
  if (!outcome) throw new ApiError("BAD_REQUEST", "Unknown call outcome.", 400);
  const note = clean(input.note);

  // "Call back at": only for the outcomes that take one; must be in the next 30 days.
  const callbackAt = CALLBACK_TIME_OUTCOMES[outcome.value] && input.callbackAt ? new Date(input.callbackAt) : null;
  if (callbackAt) {
    const now = Date.now();
    if (callbackAt.getTime() < now - 5 * 60_000) throw new ApiError("BAD_REQUEST", "The call-back time is in the past.", 400);
    if (callbackAt.getTime() > now + MAX_CALLBACK_DAYS_AHEAD * 86_400_000) {
      throw new ApiError("BAD_REQUEST", `Plan call backs within ${MAX_CALLBACK_DAYS_AHEAD} days.`, 400);
    }
  }

  // Clearing a due alert: which one, plus the screenshot of the phone's call log.
  const proof = await alertCallProof(tx, { leadId: lead.id, actor, taskId: input.taskId, proofFileId: input.proofFileId });
  await tx.leadCallAttempt.create({
    data: { leadId: lead.id, attemptedById: actor.id, outcome: input.outcome as LeadCallOutcome, notes: note, ...proof },
  });

  // The call was made: any call back that was due is done (and the alert it was made for). A new
  // call back replaces it if asked for.
  await closeCallTasks(tx, { leadId: lead.id, types: ["LEAD_CALLBACK"] }, "COMPLETED");
  if (proof.taskId) await closeCallTasks(tx, { leadId: lead.id, taskId: proof.taskId }, "COMPLETED");
  if (callbackAt && TELECALLING_PHASE.includes(lead.status)) {
    await createCallback(tx, {
      lead,
      assigneeId: activeAssignment(lead, "TELECALLING")?.assignedToId ?? actor.id,
      dueAt: callbackAt,
      createdById: actor.id,
      clientName: studentName(lead),
      note,
    });
  }

  // The status follows the call only while the lead is still in telecalling.
  let toStatus: LeadStatus = lead.status;
  if (outcome.status && TELECALLING_PHASE.includes(lead.status)) {
    toStatus = outcome.status;
    await setStatus(tx, lead, toStatus, actor.id, note ? `Call: ${outcome.label} - ${note}` : `Call: ${outcome.label}`, toStatus === "REJECTED" ? "WRONG_NUMBER" : null);
  }

  await writeAudit(tx, {
    actorId: actor.id,
    action: "LEAD_CALL_LOGGED",
    entityType: "Lead",
    entityId: lead.id,
    metadata: {
      leadCode: lead.leadCode,
      outcome: input.outcome,
      fromStatus: lead.status,
      toStatus,
      callbackAt: callbackAt?.toISOString() ?? null,
      ...(proof.taskId ? { alertCleared: true } : {}),
      ...(proof.proofFileId ? { proof: true, proofReused: proof.proofReused } : {}),
    },
  });
  return { leadId: lead.id, status: toStatus };
}

async function scheduleVisit(tx: Tx, actor: Actor, lead: Lead, input: Extract<LeadActionInput, { type: "schedule_visit" }>) {
  requireWorker(actor, lead, "TELECALLING");
  if (!TELECALLING_PHASE.includes(lead.status)) {
    throw new ApiError("BAD_REQUEST", "Visits can only be scheduled while the lead is in telecalling.", 400);
  }

  const promisedAt = new Date(input.promisedAt);
  const now = Date.now();
  if (promisedAt.getTime() < now - 5 * 60_000) throw new ApiError("BAD_REQUEST", "The visit time is in the past.", 400);
  if (promisedAt.getTime() > now + MAX_VISIT_DAYS_AHEAD * 86_400_000) {
    throw new ApiError("BAD_REQUEST", `Schedule visits within ${MAX_VISIT_DAYS_AHEAD} days.`, 400);
  }
  const note = clean(input.note);

  const open = await tx.leadVisit.findFirst({
    where: { leadId: lead.id, status: { in: [...OPEN_VISIT_STATUSES] } },
    orderBy: { promisedAt: "asc" },
    select: { id: true, promisedAt: true, status: true },
  });

  let visitId: string;
  if (open) {
    // One upcoming visit per lead: a new date reschedules it.
    await tx.leadVisit.update({ where: { id: open.id }, data: { promisedAt, status: "SCHEDULED", confirmationAt: null, ...(note ? { notes: note } : {}) } });
    await tx.leadVisitEvent.create({
      data: {
        visitId: open.id,
        eventType: "RESCHEDULED",
        previousPromisedAt: open.promisedAt,
        newPromisedAt: promisedAt,
        previousStatus: open.status,
        newStatus: "SCHEDULED",
        note,
        changedById: actor.id,
      },
    });
    await clearVisitReminders(tx, open.id);
    visitId = open.id;
  } else {
    const visit = await tx.leadVisit.create({
      data: { leadId: lead.id, promisedAt, notes: note, createdById: actor.id },
      select: { id: true },
    });
    await tx.leadVisitEvent.create({
      data: { visitId: visit.id, eventType: "CREATED", newPromisedAt: promisedAt, newStatus: "SCHEDULED", note, changedById: actor.id },
    });
    visitId = visit.id;
  }

  // Booking a visit means she spoke to them and they want to come: the lead is "Interested".
  let toStatus: LeadStatus = lead.status;
  if (lead.status !== "INTERESTED" && TELECALLING_PHASE.includes(lead.status)) {
    toStatus = "INTERESTED";
    await setStatus(tx, lead, toStatus, actor.id, open ? "Visit rescheduled" : "Visit booked");
  }

  // Booked from a due alert (e.g. "visit missed: call to reschedule"): that call is recorded with its proof.
  const proof = await recordAlertCall(tx, actor, lead, input, "ANSWERED", note);

  // She has spoken to them (call backs done) and the new visit needs its own confirmation call.
  await closeCallTasks(tx, { leadId: lead.id, types: ["LEAD_CALLBACK"] }, "COMPLETED");
  if (proof?.taskId) await closeCallTasks(tx, { leadId: lead.id, taskId: proof.taskId }, "COMPLETED");
  await createVisitConfirmation(tx, {
    lead,
    visit: { id: visitId, promisedAt },
    assigneeId: activeAssignment(lead, "TELECALLING")?.assignedToId ?? actor.id,
    createdById: actor.id,
    clientName: studentName(lead),
  });

  await writeAudit(tx, {
    actorId: actor.id,
    action: open ? "LEAD_VISIT_RESCHEDULED" : "LEAD_VISIT_SCHEDULED",
    entityType: "Lead",
    entityId: lead.id,
    metadata: {
      leadCode: lead.leadCode,
      visitId,
      promisedAt: promisedAt.toISOString(),
      previousPromisedAt: open?.promisedAt.toISOString() ?? null,
      ...(toStatus !== lead.status ? { fromStatus: lead.status, toStatus } : {}),
    },
  });
  return { leadId: lead.id, status: toStatus, visitId };
}

const VISIT_CHANGE: Record<Extract<LeadActionInput, { type: "update_visit" }>["change"], { status: LeadVisitStatus; event: LeadVisitEventType }> = {
  confirm: { status: "CONFIRMED", event: "CONFIRMED" },
  not_confirmed: { status: "NOT_CONFIRMED", event: "NOT_CONFIRMED" },
  missed: { status: "MISSED", event: "MISSED" },
  cancel: { status: "CANCELLED", event: "CANCELLED" },
};

async function updateVisit(tx: Tx, actor: Actor, lead: Lead, input: Extract<LeadActionInput, { type: "update_visit" }>) {
  requireWorker(actor, lead, "TELECALLING");
  assertOpen(lead);
  const visit = await tx.leadVisit.findFirst({ where: { id: input.visitId, leadId: lead.id }, select: { id: true, status: true } });
  if (!visit) throw new ApiError("NOT_FOUND", "Visit not found.", 404);
  if (!(OPEN_VISIT_STATUSES as readonly string[]).includes(visit.status)) {
    throw new ApiError("BAD_REQUEST", "This visit is already closed.", 400);
  }

  const change = VISIT_CHANGE[input.change];
  const note = clean(input.note);
  await tx.leadVisit.update({
    where: { id: visit.id },
    data: { status: change.status, ...(input.change === "confirm" ? { confirmationAt: new Date() } : {}) },
  });
  await tx.leadVisitEvent.create({
    data: { visitId: visit.id, eventType: change.event, previousStatus: visit.status, newStatus: change.status, note, changedById: actor.id },
  });
  if (input.change === "missed" || input.change === "cancel") await clearVisitReminders(tx, visit.id);
  // Done from a due alert: the call is recorded with its proof (not reachable = not picked).
  const proof = await recordAlertCall(tx, actor, lead, input, input.change === "not_confirmed" ? "NOT_PICKED" : "ANSWERED", note);

  // Confirmed / not reachable / didn't come / cancelled: the confirmation call is handled.
  await closeCallTasks(tx, { leadId: lead.id, types: ["VISIT_CONFIRMATION"], visitId: visit.id }, "COMPLETED");
  if (proof?.taskId) await closeCallTasks(tx, { leadId: lead.id, taskId: proof.taskId }, "COMPLETED");
  // A cancelled visit needs no "call to reschedule" either.
  if (input.change === "cancel") await closeCallTasks(tx, { leadId: lead.id, types: ["LEAD_CALLBACK"], visitId: visit.id }, "CANCELLED");

  await writeAudit(tx, {
    actorId: actor.id,
    action: "LEAD_VISIT_UPDATED",
    entityType: "Lead",
    entityId: lead.id,
    metadata: { leadCode: lead.leadCode, visitId: visit.id, fromStatus: visit.status, toStatus: change.status },
  });
  return { leadId: lead.id, status: lead.status, visitId: visit.id };
}

// ------------------------------------------------------------------------------------- assignment

/**
 * Same rules as the new-lead form: an active telecaller / counsellor (or admin) who works in the
 * lead's branch. Shared with "Start new lead" on the client profile.
 */
export async function requireEligibleAssignee(tx: Tx, userId: string, type: LeadAssignmentType, branchId: string | null) {
  const assignee = await tx.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, isActive: true, roles: true, branchId: true, branchAccesses: { select: { branchId: true } }, employee: { select: { employmentStatus: true } } },
  });
  const role = type === "TELECALLING" ? "TELECALLER" : "COUNSELOR";
  const assigneeIsAdmin = Boolean(assignee && isAdmin(assignee.roles));
  const eligible =
    Boolean(assignee?.isActive) &&
    (assigneeIsAdmin || (Boolean(assignee?.roles.includes(role)) && assignee?.employee?.employmentStatus === "ACTIVE"));
  if (!assignee || !eligible) {
    throw new ApiError("BAD_REQUEST", `Choose an active ${type === "TELECALLING" ? "telecaller" : "counsellor"} or administrator.`, 400);
  }
  const branches = getAccessibleBranchIds(assignee);
  if (branchId && branches !== null && !branches.includes(branchId)) {
    throw new ApiError("BAD_REQUEST", "The selected person does not work in this lead's branch.", 400);
  }
  return assignee;
}

async function assignLead(tx: Tx, actor: Actor, lead: Lead, input: Extract<LeadActionInput, { type: "assign" }>) {
  const type = input.assignmentType;
  // Closed leads keep their people. One exception: an administrator may change the counsellor of a
  // converted lead (e.g. the counsellor left). Commission is not moved by this (see Finance rules).
  const adminCounsellorChange = type === "COUNSELLING" && lead.status === "CONVERTED" && isAdmin(actor.roles);
  if (!adminCounsellorChange) assertOpen(lead);
  const current = activeAssignment(lead, type);
  if (current?.assignedToId === input.assignedToId) {
    throw new ApiError("CONFLICT", "The lead is already assigned to this person.", 409);
  }

  const assignee = await requireEligibleAssignee(tx, input.assignedToId, type, lead.branchId);

  const now = new Date();
  if (current) await tx.leadAssignment.update({ where: { id: current.id }, data: { endedAt: now } });
  await tx.leadAssignment.create({
    data: { leadId: lead.id, assignedToId: assignee.id, assignedById: actor.id, type, note: clean(input.note) ?? (current ? "Reassigned" : null) },
  });

  // Status moves forward only from earlier stages (reassigning a counsellor keeps the stage).
  let toStatus: LeadStatus = lead.status;
  if (type === "COUNSELLING" && (TELECALLING_PHASE.includes(lead.status) || lead.status === "REJECTED")) toStatus = "COUNSELORASSIGNED";
  if (type === "TELECALLING" && lead.status === "NEW") toStatus = "TELECALLERASSIGNED";
  await setStatus(tx, lead, toStatus, actor.id, `${type === "TELECALLING" ? "Telecaller" : "Counsellor"} assigned: ${assignee.name}`);

  // Counsellor assigned at the desk = the student came: close the open visit as completed.
  if (type === "COUNSELLING") {
    const openVisits = await tx.leadVisit.findMany({ where: { leadId: lead.id, status: { in: [...OPEN_VISIT_STATUSES] } }, select: { id: true, status: true } });
    for (const visit of openVisits) {
      await tx.leadVisit.update({ where: { id: visit.id }, data: { status: "COMPLETED", actualVisitAt: now } });
      await tx.leadVisitEvent.create({
        data: { visitId: visit.id, eventType: "COMPLETED", previousStatus: visit.status, newStatus: "COMPLETED", note: "Counsellor assigned at visit", changedById: actor.id },
      });
      await clearVisitReminders(tx, visit.id);
    }
    // The student is here: no more calls to make for this lead.
    await closeCallTasks(tx, { leadId: lead.id }, "CANCELLED");
  }
  // New telecaller: the open call tasks move to them.
  if (type === "TELECALLING") await reassignCallTasks(tx, lead.id, assignee.id);

  await writeAudit(tx, {
    actorId: actor.id,
    action: current ? "LEAD_REASSIGNED" : "LEAD_ASSIGNED",
    entityType: "Lead",
    entityId: lead.id,
    metadata: { leadCode: lead.leadCode, assignmentType: type, fromUserId: current?.assignedToId ?? null, toUserId: assignee.id, fromStatus: lead.status, toStatus },
  });

  const event = type === "TELECALLING" ? "LEAD_ASSIGNED_TELECALLING" : "LEAD_ASSIGNED_COUNSELLING";
  await notify(tx, {
    event,
    title: "Lead assigned to you",
    message: `${studentName(lead)} has been assigned to you for ${type === "TELECALLING" ? "calling" : "counselling"}.`,
    branchId: lead.branchId,
    assigneeIds: [assignee.id],
    actorId: actor.id,
    context: context(lead),
    link: leadProfileLink(lead.client.id, lead.id),
    entity: { type: "Lead", id: lead.id },
  });
  if (current) {
    await notify(tx, {
      event,
      title: "Lead reassigned",
      message: `${studentName(lead)} was reassigned to ${assignee.name}.`,
      branchId: lead.branchId,
      assigneeIds: [current.assignedToId],
      assigneesOnly: true,
      actorId: actor.id,
      context: context(lead),
      // The previous person may no longer open this profile, so this one points to their queue.
      link: type === "TELECALLING" ? "/telecalling" : "/counselling",
      entity: { type: "Lead", id: lead.id },
    });
  }

  // Counsellor assigned (e.g. the student walked in): tell the telecaller their lead moved on.
  const telecaller = activeAssignment(lead, "TELECALLING");
  if (type === "COUNSELLING" && !current && telecaller && telecaller.assignedToId !== actor.id) {
    await notify(tx, {
      event: "LEAD_HANDED_TO_COUNSELLOR",
      title: "Your lead is with a counsellor",
      message: `${studentName(lead)} was assigned to counsellor ${assignee.name}.`,
      branchId: lead.branchId,
      assigneeIds: [telecaller.assignedToId],
      assigneesOnly: true,
      actorId: actor.id,
      context: context(lead),
      link: leadProfileLink(lead.client.id, lead.id),
      entity: { type: "Lead", id: lead.id },
    });
  }
  return { leadId: lead.id, status: toStatus };
}

// ------------------------------------------------------------------------------------- counselling

async function counsellingStatus(tx: Tx, actor: Actor, lead: Lead, input: Extract<LeadActionInput, { type: "counselling_status" }>) {
  requireWorker(actor, lead, "COUNSELLING");
  if (!COUNSELLING_PHASE.includes(lead.status)) throw new ApiError("BAD_REQUEST", "This lead is not in counselling.", 400);
  const note = clean(input.note);

  // "Continue" from the counselling check-in: the lead stays in counselling. The history row is
  // what restarts the check-in clock (features/lead-work/server/counselling-check-ins.ts).
  if (input.status === "COUNSELLING" && lead.status === "COUNSELLING") {
    const reason = note ? `${STILL_IN_COUNSELLING} - ${note}` : STILL_IN_COUNSELLING;
    await tx.leadStatusHistory.create({
      data: { leadId: lead.id, fromStatus: "COUNSELLING", toStatus: "COUNSELLING", changedById: actor.id, source: "USER", reason: reason.slice(0, 500) },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "LEAD_COUNSELLING_CONTINUED",
      entityType: "Lead",
      entityId: lead.id,
      metadata: { leadCode: lead.leadCode },
    });
    return { leadId: lead.id, status: lead.status };
  }

  const label = input.status === "COUNSELLING" ? "Counselling started" : "Marked cold";
  await setStatus(tx, lead, input.status, actor.id, note ? `${label} - ${note}` : label);
  await writeAudit(tx, {
    actorId: actor.id,
    action: "LEAD_STATUS_CHANGED",
    entityType: "Lead",
    entityId: lead.id,
    metadata: { leadCode: lead.leadCode, fromStatus: lead.status, toStatus: input.status },
  });
  return { leadId: lead.id, status: input.status };
}

async function rejectLead(tx: Tx, actor: Actor, lead: Lead, input: Extract<LeadActionInput, { type: "reject" }>) {
  // Whoever has the lead at this stage rejects it: the telecaller, then the counsellor.
  if (TELECALLING_PHASE.includes(lead.status)) requireWorker(actor, lead, "TELECALLING");
  else if (COUNSELLING_PHASE.includes(lead.status)) requireWorker(actor, lead, "COUNSELLING");
  else throw new ApiError("BAD_REQUEST", "This lead is already closed.", 400);

  const reason = REJECTION_REASONS.find((item) => item.value === input.reason);
  const note = clean(input.note);
  await setStatus(tx, lead, "REJECTED", actor.id, note ? `${reason?.label} - ${note}` : (reason?.label ?? null), input.reason as LeadRejectionReason);
  await closeCallTasks(tx, { leadId: lead.id }, "CANCELLED");
  await writeAudit(tx, {
    actorId: actor.id,
    action: "LEAD_REJECTED",
    entityType: "Lead",
    entityId: lead.id,
    metadata: { leadCode: lead.leadCode, reason: input.reason, fromStatus: lead.status },
  });
  return { leadId: lead.id, status: "REJECTED" as const };
}

async function convertLead(tx: Tx, actor: Actor, lead: Lead, input: Extract<LeadActionInput, { type: "convert" }>) {
  requireWorker(actor, lead, "COUNSELLING");
  if (!COUNSELLING_PHASE.includes(lead.status)) throw new ApiError("BAD_REQUEST", "Only leads in counselling can be converted.", 400);
  if (lead.registration) throw new ApiError("CONFLICT", "This lead is already converted.", 409);
  if (!lead.branchId) throw new ApiError("BAD_REQUEST", "Set the lead's branch before converting.", 400);

  const registration = await tx.registration.create({
    data: { registrationCode: generateRecordCode("REG"), leadId: lead.id, clientId: lead.client.id, registeredById: actor.id, branchId: lead.branchId },
    select: { id: true, registrationCode: true },
  });

  // The application Filing will work on: the lead's own, or a new one (channel leads have none).
  let applicationId = lead.originatedApplication?.id ?? null;
  if (applicationId) {
    await tx.application.update({ where: { id: applicationId }, data: { registrationId: registration.id } });
  } else {
    if (!input.applicationType) throw new ApiError("BAD_REQUEST", "Choose the application type (Study abroad or Tourist visa).", 400);
    const application = await createApplication(tx, lead, input.applicationType, registration.id);
    applicationId = application.id;
  }
  // Document checklist for Filing / Reception (from Settings → Documents for this visa type).
  await ensureChecklist(tx, applicationId);

  const note = clean(input.note);
  await setStatus(tx, lead, "CONVERTED", actor.id, note ? `Converted - ${note}` : "Converted");
  await closeCallTasks(tx, { leadId: lead.id }, "CANCELLED");
  await writeAudit(tx, {
    actorId: actor.id,
    action: "LEAD_CONVERTED",
    entityType: "Lead",
    entityId: lead.id,
    metadata: { leadCode: lead.leadCode, registrationId: registration.id, registrationCode: registration.registrationCode, applicationId, fromStatus: lead.status },
  });
  // Commission (₹4,000 counsellor / ₹1,000 telecaller) is recorded in the lead-profile phase.

  await notify(tx, {
    event: "LEAD_CONVERTED",
    title: "Lead converted: ready for filing",
    message: `${studentName(lead)} was converted. Start the application file.`,
    branchId: lead.branchId,
    actorId: actor.id,
    context: context(lead),
    link: leadProfileLink(lead.client.id, lead.id),
    entity: { type: "Lead", id: lead.id },
  });
  return { leadId: lead.id, status: "CONVERTED" as const, registrationId: registration.id };
}

function createApplication(tx: Tx, lead: Lead, type: ApplicationType, registrationId: string | null) {
  return tx.application.create({
    data: {
      applicationCode: generateRecordCode("APP"),
      clientId: lead.client.id,
      branchId: lead.branchId as string,
      type,
      status: "INTAKE",
      originatingLeadId: lead.id,
      registrationId,
    },
    select: { id: true, status: true, submittedAt: true, visaStampedAt: true },
  });
}

// ------------------------------------------------------------------------------------- filing

async function applicationStatus(tx: Tx, actor: Actor, lead: Lead, input: Extract<LeadActionInput, { type: "application_status" }>) {
  if (!isAdmin(actor.roles) && !hasPermission(actor.roles, "FILING_READ")) {
    throw new ApiError("FORBIDDEN", "Only the filing team can change the application status.", 403);
  }
  if (lead.status !== "CONVERTED") throw new ApiError("BAD_REQUEST", "Only converted leads are in filing.", 400);
  if (!lead.branchId) throw new ApiError("BAD_REQUEST", "This lead has no branch.", 400);

  let application = lead.originatedApplication;
  if (!application) {
    // Older converted leads without an application: create it now.
    if (!input.applicationType) throw new ApiError("BAD_REQUEST", "Choose the application type (Study abroad or Tourist visa).", 400);
    application = await createApplication(tx, lead, input.applicationType, lead.registration?.id ?? null);
  }
  if (application.status === input.status) throw new ApiError("BAD_REQUEST", "The application already has this status.", 400);

  const now = new Date();
  await tx.application.update({
    where: { id: application.id },
    data: {
      status: input.status,
      ...(input.status === "SUBMITTED" && !application.submittedAt ? { submittedAt: now } : {}),
      ...(input.status === "VISA_STAMPED" && !application.visaStampedAt ? { visaStampedAt: now } : {}),
    },
  });

  const note = clean(input.note);
  await writeAudit(tx, {
    actorId: actor.id,
    action: "APPLICATION_STATUS_CHANGED",
    entityType: "Application",
    entityId: application.id,
    metadata: { leadId: lead.id, leadCode: lead.leadCode, fromStatus: application.status, toStatus: input.status, note },
  });

  const label = APPLICATION_STATUS_LABEL[input.status];
  const counsellor = activeAssignment(lead, "COUNSELLING");
  await notify(tx, {
    event: "APPLICATION_STATUS_CHANGED",
    title: `Application: ${label}`,
    message: `${studentName(lead)}'s application is now "${label}".`,
    branchId: lead.branchId,
    assigneeIds: counsellor ? [counsellor.assignedToId] : [],
    actorId: actor.id,
    context: context(lead),
    link: leadProfileLink(lead.client.id, lead.id),
    entity: { type: "Lead", id: lead.id },
  });
  return { leadId: lead.id, status: lead.status, applicationStatus: input.status };
}
