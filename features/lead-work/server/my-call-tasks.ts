import "server-only";

import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { prisma } from "@/lib/prisma";
import { getSettings, settingsResolver } from "@/lib/settings/settings";

import type { MyCallTask, MyCallTasksResponse } from "../types";
import { CALL_TASK_TYPES } from "./call-tasks";

const AHEAD_MS = 24 * 3_600_000; // the bar also needs the ones coming up today, to appear on time

/**
 * The signed-in person's open call tasks: overdue ones and those due in the next 24 hours.
 * Snooze rules follow each lead's branch; office hours follow the person's own branch.
 */
export async function listMyCallTasks(user: { id: string; branchId: string | null }): Promise<MyCallTasksResponse> {
  const [settingsFor, rows] = await Promise.all([
    settingsResolver(["telecalling.maxSnoozes", "telecalling.snoozeMinutes", "office.defaultShift", "office.weeklyOff"]),
    prisma.task.findMany({
      where: {
        assigneeId: user.id,
        type: { in: [...CALL_TASK_TYPES] },
        status: { in: ["OPEN", "IN_PROGRESS"] },
        dueAt: { lte: new Date(Date.now() + AHEAD_MS) },
        leadId: { not: null },
      },
      orderBy: { dueAt: "asc" },
      take: 50,
      select: {
        id: true,
        type: true,
        title: true,
        description: true,
        dueAt: true,
        snoozedUntil: true,
        snoozeCount: true,
        visitId: true,
        branchId: true,
        lead: { select: { id: true, leadCode: true, client: { select: { id: true, givenName: true, middleName: true, surname: true, phone: true } } } },
        visit: { select: { id: true, promisedAt: true, status: true } },
      },
    }),
  ]);

  const tasks: MyCallTask[] = rows.flatMap((row) => {
    if (!row.lead || !row.dueAt) return [];
    const client = row.lead.client;
    const branch = settingsFor(row.branchId);
    return [
      {
        id: row.id,
        type: row.type as MyCallTask["type"],
        title: row.title,
        dueAt: row.dueAt.toISOString(),
        snoozedUntil: row.snoozedUntil?.toISOString() ?? null,
        snoozeCount: row.snoozeCount,
        maxSnoozes: branch["telecalling.maxSnoozes"],
        snoozeMinutes: branch["telecalling.snoozeMinutes"],
        missedVisit: row.type === "LEAD_CALLBACK" && Boolean(row.visitId),
        note: row.description,
        lead: {
          id: row.lead.id,
          clientId: client.id,
          leadCode: row.lead.leadCode,
          clientName: [client.givenName, client.middleName, client.surname].filter(Boolean).join(" ").trim() || "Unnamed client",
          phone: client.phone,
        },
        visit: row.visit ? { id: row.visit.id, promisedAt: row.visit.promisedAt.toISOString(), status: row.visit.status } : null,
      },
    ];
  });

  const own = settingsFor(user.branchId);
  return { tasks, office: { defaultShift: own["office.defaultShift"], weeklyOff: own["office.weeklyOff"] } };
}

/**
 * Snooze a due call for a few minutes. Only the person it is assigned to, only a limited number
 * of times (the lead branch's rule); it never delays the escalation (that counts from the due
 * time). Audited.
 */
export async function snoozeCallTask(taskId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const task = await tx.task.findFirst({
      where: { id: taskId, assigneeId: userId, type: { in: [...CALL_TASK_TYPES] }, status: { in: ["OPEN", "IN_PROGRESS"] } },
      select: { id: true, snoozeCount: true, dueAt: true, branchId: true, leadId: true, lead: { select: { leadCode: true } } },
    });
    if (!task) throw new ApiError("NOT_FOUND", "This call is not open or not yours.", 404);
    if (task.dueAt && task.dueAt.getTime() > Date.now()) throw new ApiError("BAD_REQUEST", "This call is not due yet.", 400);

    const settings = await getSettings(["telecalling.maxSnoozes", "telecalling.snoozeMinutes"], { branchId: task.branchId, db: tx });
    if (task.snoozeCount >= settings["telecalling.maxSnoozes"]) {
      throw new ApiError("BAD_REQUEST", "No more snoozes for this call. Make the call and log it.", 400);
    }

    const until = new Date(Date.now() + settings["telecalling.snoozeMinutes"] * 60_000);
    // Guarded update: two clicks at once cannot both snooze.
    const updated = await tx.task.updateMany({
      where: { id: task.id, snoozeCount: task.snoozeCount },
      data: { snoozedUntil: until, snoozeCount: { increment: 1 } },
    });
    if (updated.count === 0) throw new ApiError("CONFLICT", "Already snoozed.", 409);

    await writeAudit(tx, {
      actorId: userId,
      action: "CALL_TASK_SNOOZED",
      entityType: "Lead",
      entityId: task.leadId ?? task.id,
      branchId: task.branchId,
      metadata: { leadCode: task.lead?.leadCode ?? null, taskId: task.id, snoozeCount: task.snoozeCount + 1, until: until.toISOString() },
    });
    return { id: task.id, snoozedUntil: until.toISOString() };
  });
}
