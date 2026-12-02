import "server-only";

import { notify } from "@/lib/notifications/notify";
import { prisma } from "@/lib/prisma";

const HOUR = 60 * 60 * 1000;

/**
 * Job tick: tells the assignee when a follow-up (from a profile note) is due within the hour, and
 * once more if it becomes overdue. Each reminder is sent once (key = task + kind + due time), so a
 * new due date gives new reminders. Clicking opens the note on the client profile.
 */
export async function sendFollowUpReminders(limit = 200): Promise<number> {
  const now = new Date();
  const tasks = await prisma.task.findMany({
    where: { type: "LEAD_FOLLOW_UP", status: { in: ["OPEN", "IN_PROGRESS"] }, dueAt: { lte: new Date(now.getTime() + HOUR) }, note: { isNot: null } },
    orderBy: { dueAt: "asc" },
    take: limit,
    select: { id: true, title: true, dueAt: true, assigneeId: true, branchId: true, note: { select: { id: true, clientId: true, deletedAt: true } } },
  });

  let sent = 0;
  for (const task of tasks) {
    if (!task.dueAt || !task.note || task.note.deletedAt) continue;
    const overdue = task.dueAt.getTime() < now.getTime();
    const kind = overdue ? "overdue" : "due";
    const dedupeKey = `follow-up:${task.id}:${kind}:${task.dueAt.toISOString()}`;
    const existing = await prisma.notification.findFirst({ where: { dedupeKey }, select: { id: true } });
    if (existing) continue;

    sent += await notify(prisma, {
      event: "TASK_DUE",
      title: overdue ? "Follow-up overdue" : "Follow-up due soon",
      message: task.title,
      branchId: task.branchId,
      assigneeIds: [task.assigneeId],
      assigneesOnly: true,
      link: `/clients/${task.note.clientId}?note=${task.note.id}`,
      entity: { type: "Task", id: task.id },
      dueAt: task.dueAt,
      dedupeKey,
    });
  }
  return sent;
}
