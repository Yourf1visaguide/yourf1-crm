import "server-only";

import { notify } from "@/lib/notifications/notify";
import { prisma } from "@/lib/prisma";

import { OPEN_VISIT_STATUSES } from "../views";

const TIME_ZONE = "Asia/Kolkata";
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }); // YYYY-MM-DD
const timeFormat = new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" });

function istDay(date: Date) {
  return dayFormat.format(date);
}

function istMidnight(day: string, addDays = 0) {
  const date = new Date(`${day}T00:00:00.000+05:30`);
  date.setUTCDate(date.getUTCDate() + addDays);
  return date;
}

/**
 * Job tick: reminds the telecaller to call and confirm visits that are tomorrow (day before) and
 * again on the day. Each reminder is sent once (key = visit + date + kind); rescheduling gives a
 * new date, so new reminders.
 */
export async function sendVisitReminders(limit = 200): Promise<number> {
  const today = istDay(new Date());
  const visits = await prisma.leadVisit.findMany({
    where: { status: { in: [...OPEN_VISIT_STATUSES] }, promisedAt: { gte: istMidnight(today), lt: istMidnight(today, 2) } },
    orderBy: { promisedAt: "asc" },
    take: limit,
    select: {
      id: true,
      promisedAt: true,
      lead: {
        select: {
          id: true,
          leadCode: true,
          branchId: true,
          branch: { select: { name: true } },
          client: { select: { givenName: true, surname: true } },
          assignments: { where: { endedAt: null, type: "TELECALLING" }, select: { assignedToId: true } },
        },
      },
    },
  });

  let sent = 0;
  for (const visit of visits) {
    const day = istDay(visit.promisedAt);
    const kind = day === today ? "today" : "tomorrow";
    const dedupeKey = `visit-reminder:${visit.id}:${day}:${kind}`;
    // Already reminded (even if read or archived): never send the same reminder twice.
    const existing = await prisma.notification.findFirst({ where: { dedupeKey }, select: { id: true } });
    if (existing) continue;

    const { lead } = visit;
    const name = [lead.client.givenName, lead.client.surname].map((part) => part?.trim()).filter(Boolean).join(" ") || "A lead";
    sent += await notify(prisma, {
      event: "VISIT_REMINDER",
      title: kind === "today" ? "Visit today" : "Visit tomorrow",
      message: `${name} is visiting ${kind} at ${timeFormat.format(visit.promisedAt)}. Call to confirm.`,
      branchId: lead.branchId,
      assigneeIds: lead.assignments.map((assignment) => assignment.assignedToId),
      assigneesOnly: true,
      context: { studentName: name, leadCode: lead.leadCode, branchName: lead.branch?.name ?? null },
      link: "/telecalling?tab=visit",
      entity: { type: "Lead", id: lead.id },
      dueAt: visit.promisedAt,
      dedupeKey,
    });
  }
  return sent;
}
