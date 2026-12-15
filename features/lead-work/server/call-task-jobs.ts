import "server-only";

import { writeAudit } from "@/lib/audit/audit";
import { notify, notificationTransaction } from "@/lib/notifications/notify";
import { prisma } from "@/lib/prisma";
import { settingsResolver } from "@/lib/settings/settings";
import { addWorkingMinutes, dayInfo, istDay, istTime, shiftStart } from "@/lib/work-time/calendar";
import { loadWorkTime } from "@/lib/work-time/working-hours";
import { leadProfileLink } from "@/features/client-profile/links";

import { OPEN_VISIT_STATUSES, TELECALLING_PHASE } from "../views";
import { CALL_TASK_TYPES, callTaskKey, closeCallTasks, createCallback } from "./call-tasks";

/**
 * Job tick (every minute): call tasks of the telecallers.
 *  1. Missed visits → "call to reschedule" task.
 *  2. Due tasks → one notification to the telecaller (the bar shows them on time anyway).
 *  3. Not handled in time → one escalation to Reception (of the branch) and Admin.
 *     Time counts only in the telecaller's shift; if she is absent, it escalates at the start of
 *     the office day so someone else can call.
 */
export async function runCallTaskJobs(now = new Date()) {
  const missedVisits = await createMissedVisitCallbacks(now);
  const due = await notifyDueCallTasks(now);
  const escalated = await escalateCallTasks(now);
  return { missedVisits, due, escalated };
}

const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const dayTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const leadSelect = {
  id: true,
  leadCode: true,
  branchId: true,
  branch: { select: { name: true } },
  client: { select: { id: true, givenName: true, surname: true } },
} as const;

function nameOf(lead: { client: { givenName: string | null; surname: string | null } }) {
  return [lead.client.givenName, lead.client.surname].map((part) => part?.trim()).filter(Boolean).join(" ") || "A lead";
}

// ------------------------------------------------------------------------------------------ missed

// Smallest "missed after" a branch can set (registry minimum); each branch's own value is applied below.
const MIN_MISSED_AFTER_MINUTES = 15;

async function createMissedVisitCallbacks(now: Date, limit = 100) {
  const settingsFor = await settingsResolver(["telecalling.visitMissedAfterMinutes"]);
  const visits = await prisma.leadVisit.findMany({
    where: {
      status: { in: [...OPEN_VISIT_STATUSES] },
      promisedAt: { lte: new Date(now.getTime() - MIN_MISSED_AFTER_MINUTES * 60_000) },
      // Still with the telecaller (a counsellor assigned at the desk closes the visit anyway).
      lead: { status: { in: [...TELECALLING_PHASE] } },
    },
    orderBy: { promisedAt: "asc" },
    take: limit,
    select: {
      id: true,
      promisedAt: true,
      lead: { select: { ...leadSelect, assignments: { where: { endedAt: null, type: "TELECALLING" }, select: { assignedToId: true } } } },
      // Already asked to call about this date? (a reschedule moves the same visit to a new date)
      tasks: { where: { type: "LEAD_CALLBACK" }, select: { createdAt: true } },
    },
  });

  let created = 0;
  for (const visit of visits) {
    const afterMinutes = settingsFor(visit.lead.branchId)["telecalling.visitMissedAfterMinutes"];
    if (visit.promisedAt.getTime() > now.getTime() - afterMinutes * 60_000) continue; // not missed yet in this branch
    if (visit.tasks.some((task) => task.createdAt >= visit.promisedAt)) continue;
    const telecallerId = visit.lead.assignments[0]?.assignedToId;
    if (!telecallerId) continue;
    await prisma.$transaction(async (tx) => {
      await closeCallTasks(tx, { leadId: visit.lead.id, types: ["VISIT_CONFIRMATION"], visitId: visit.id }, "CANCELLED");
      await createCallback(tx, {
        lead: visit.lead,
        assigneeId: telecallerId,
        dueAt: now,
        createdById: null,
        clientName: nameOf(visit.lead),
        visitId: visit.id,
        missedVisit: true,
        note: `Visit was planned for ${dayTime.format(visit.promisedAt)}.`,
      });
    });
    created++;
  }
  return created;
}

// --------------------------------------------------------------------------------------------- due

async function notifyDueCallTasks(now: Date, limit = 200) {
  const tasks = await prisma.task.findMany({
    where: { type: { in: [...CALL_TASK_TYPES] }, status: { in: ["OPEN", "IN_PROGRESS"] }, dueAt: { lte: now }, leadId: { not: null } },
    orderBy: { dueAt: "asc" },
    take: limit,
    select: { id: true, type: true, title: true, dueAt: true, assigneeId: true, visitId: true, lead: { select: leadSelect }, visit: { select: { promisedAt: true } } },
  });
  if (tasks.length === 0) return 0;

  const sent = new Set(
    (await prisma.notification.findMany({ where: { dedupeKey: { in: tasks.map((task) => callTaskKey(task.id, "due")) } }, select: { dedupeKey: true } })).map(
      (row) => row.dedupeKey,
    ),
  );

  let count = 0;
  for (const task of tasks) {
    const key = callTaskKey(task.id, "due");
    if (sent.has(key) || !task.lead || !task.dueAt) continue;
    const name = nameOf(task.lead);
    const confirm = task.type === "VISIT_CONFIRMATION";
    count += await notify(prisma, {
      event: confirm ? "VISIT_REMINDER" : "CALL_DUE",
      title: confirm ? "Confirm visit" : task.visitId ? "Visit missed: call to reschedule" : "Call back now",
      message: confirm && task.visit
        ? `Call ${name} to confirm the visit on ${dayTime.format(task.visit.promisedAt)}.`
        : task.visitId
          ? `${name} did not come for the visit. Call to reschedule.`
          : `You promised to call ${name} back at ${time.format(task.dueAt)}.`,
      branchId: task.lead.branchId,
      assigneeIds: [task.assigneeId],
      assigneesOnly: true,
      context: { studentName: name, leadCode: task.lead.leadCode, branchName: task.lead.branch?.name ?? null },
      link: leadProfileLink(task.lead.client.id, task.lead.id),
      entity: { type: "Lead", id: task.lead.id },
      dueAt: task.dueAt,
      dedupeKey: key,
    });
  }
  return count;
}

// -------------------------------------------------------------------------------------- escalation

async function escalateCallTasks(now: Date, limit = 200) {
  const tasks = await prisma.task.findMany({
    where: { type: { in: [...CALL_TASK_TYPES] }, status: { in: ["OPEN", "IN_PROGRESS"] }, escalatedAt: null, dueAt: { lte: now }, leadId: { not: null } },
    orderBy: { dueAt: "asc" },
    take: limit,
    select: {
      id: true,
      type: true,
      dueAt: true,
      visitId: true,
      assigneeId: true,
      assignee: { select: { name: true } },
      lead: { select: leadSelect },
      visit: { select: { promisedAt: true } },
    },
  });
  if (tasks.length === 0) return 0;

  // Timings follow the lead's branch (branch value → company value → default).
  const settingsFor = await settingsResolver(["telecalling.escalateAfterMinutes", "telecalling.visitConfirmHoursBefore"]);
  // Attendance is loaded from the oldest due day (at most two weeks back, so today is included).
  const oldestDue = Math.max((tasks[0].dueAt as Date).getTime(), now.getTime() - 14 * 86_400_000);
  const work = await loadWorkTime(
    tasks.map((task) => task.assigneeId),
    istDay(new Date(oldestDue)),
  );
  const today = istDay(now);

  let count = 0;
  for (const task of tasks) {
    if (!task.lead || !task.dueAt) continue;
    const settings = settingsFor(task.lead.branchId);
    const person = work.person(task.assigneeId);
    const defaults = work.defaultsFor(task.assigneeId);
    const absent = dayInfo(person, today, defaults).absent;

    let escalateAt: Date | null;
    if (absent) {
      // She is not in today: tell Reception/Admin once the lead's branch opens, so someone else calls.
      const officeStart = istTime(today, work.branchDefaults(task.lead.branchId).defaultShift.start);
      escalateAt = new Date(Math.max(task.dueAt.getTime(), officeStart.getTime()));
    } else {
      escalateAt = addWorkingMinutes(person, task.dueAt, settings["telecalling.escalateAfterMinutes"], defaults);
      if (task.type === "VISIT_CONFIRMATION" && task.visit) {
        // Unconfirmed visit: N hours before the visit, but not before her shift starts that day.
        const promised = task.visit.promisedAt;
        const hoursBefore = new Date(promised.getTime() - settings["telecalling.visitConfirmHoursBefore"] * 3_600_000);
        const dayStart = shiftStart(person, istDay(promised), defaults);
        const visitRule = dayStart && dayStart > hoursBefore ? dayStart : hoursBefore;
        escalateAt = escalateAt && escalateAt < visitRule ? escalateAt : visitRule;
      }
    }
    if (!escalateAt || now < escalateAt) continue;

    const lead = task.lead;
    const name = nameOf(lead);
    const telecaller = task.assignee.name;
    const confirm = task.type === "VISIT_CONFIRMATION";
    const what = confirm ? "visit confirmation" : task.visitId ? "call to reschedule a missed visit" : "call back";
    const message = absent
      ? `${telecaller} is absent today: the ${what} with ${name} (due ${dayTime.format(task.dueAt)}) needs someone else.`
      : confirm && task.visit
        ? `${name} is visiting ${dayTime.format(task.visit.promisedAt)} and ${telecaller} has not confirmed the visit.`
        : `${telecaller} has not done the ${what} with ${name} (due ${dayTime.format(task.dueAt)}).`;

    await notificationTransaction(async (tx) => {
      // Claim it first, so two job runs at once cannot both escalate.
      const claimed = await tx.task.updateMany({ where: { id: task.id, escalatedAt: null }, data: { escalatedAt: now } });
      if (claimed.count === 0) return;
      await notify(tx, {
        event: "CALL_ESCALATED",
        title: absent ? "Telecaller absent: call needs someone" : confirm ? "Visit not confirmed" : "Call not done",
        message,
        branchId: lead.branchId,
        context: { studentName: name, leadCode: lead.leadCode, branchName: lead.branch?.name ?? null, detail: telecaller },
        link: leadProfileLink(lead.client.id, lead.id),
        entity: { type: "Lead", id: lead.id },
        dueAt: task.dueAt,
        dedupeKey: callTaskKey(task.id, "escalated"),
      });
      await writeAudit(tx, {
        actorId: null,
        action: "CALL_TASK_ESCALATED",
        entityType: "Lead",
        entityId: lead.id,
        branchId: lead.branchId,
        metadata: { leadCode: lead.leadCode, taskId: task.id, taskType: task.type, telecallerId: task.assigneeId, telecaller, absent, dueAt: task.dueAt?.toISOString() },
      });
    });
    count++;
  }
  return count;
}
