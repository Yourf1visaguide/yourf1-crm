import "server-only";

import { writeAudit } from "@/lib/audit/audit";
import { logError } from "@/lib/log-error";
import { notificationTransaction, notify, resolveNotification } from "@/lib/notifications/notify";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings/settings";
import { addClockHoursSkippingOff } from "@/lib/work-time/clock-hours";
import type { Prisma } from "@/prisma/generated/prisma/client";

import { publishInboxChange } from "./inbox-realtime";

/**
 * Inbox reply time (user's rule, 15 Dec): a student's WhatsApp message must get a STAFF reply
 * within "inbox.replyWithinHours" (24 by default) clock hours, weekly off days (Sunday) skipped.
 *  - The clock starts at the first unanswered student message (later messages don't move it).
 *  - A staff reply (accepted by WhatsApp) or closing the chat stops it. Automatic messages and
 *    internal notes don't.
 *  - Past the time: Admin gets an urgent notification + an Action center item (once per wait).
 * Stored on the conversation: slaDueAt (clock running) and slaBreachedAt (Admin alerted).
 */

type Tx = Prisma.TransactionClient;

const LIMIT = 100;

export const slaDedupeKey = (conversationId: string) => `inbox-sla:${conversationId}`;

/** A student message arrived: start the clock unless it is already running. */
export async function startReplyClock(tx: Tx, conversationId: string, branchId: string, messageAt: Date) {
  const settings = await getSettings(["inbox.replyWithinHours", "office.weeklyOff"], { branchId, db: tx });
  const dueAt = addClockHoursSkippingOff(messageAt, settings["inbox.replyWithinHours"], settings["office.weeklyOff"]);
  await tx.conversation.updateMany({ where: { id: conversationId, slaDueAt: null }, data: { slaDueAt: dueAt } });
}

/** Staff replied or closed the chat: stop the clock and clear Admin's alert. */
export async function stopReplyClock(tx: Tx, conversationId: string) {
  const current = await tx.conversation.findUnique({ where: { id: conversationId }, select: { slaDueAt: true, slaBreachedAt: true } });
  if (!current || (!current.slaDueAt && !current.slaBreachedAt)) return;
  await tx.conversation.update({ where: { id: conversationId }, data: { slaDueAt: null, slaBreachedAt: null } });
  if (current.slaBreachedAt) await resolveNotification(tx, slaDedupeKey(conversationId));
}

const nameOf = (row: { contactName: string | null; contactPhone: string | null; client: { givenName: string | null; surname: string | null } }) =>
  [row.client.givenName, row.client.surname].filter(Boolean).join(" ").trim() || row.contactName || row.contactPhone || "A student";

/** Job tick: alert Admin about chats past their reply time (each wait alerted once). */
export async function runInboxSlaJobs(now = new Date()): Promise<number> {
  const due = await prisma.conversation.findMany({
    where: { slaDueAt: { lte: now }, slaBreachedAt: null, status: { not: "CLOSED" } },
    orderBy: { slaDueAt: "asc" },
    take: LIMIT,
    select: {
      id: true,
      branchId: true,
      clientId: true,
      contactName: true,
      contactPhone: true,
      lastInboundAt: true,
      branch: { select: { name: true } },
      client: { select: { givenName: true, surname: true } },
    },
  });

  let alerted = 0;
  for (const row of due) {
    try {
      const claimed = await notificationTransaction(async (tx) => {
        // Only one tick alerts, and only if nobody replied in the meantime.
        const marked = await tx.conversation.updateMany({
          where: { id: row.id, slaBreachedAt: null, slaDueAt: { lte: now } },
          data: { slaBreachedAt: now },
        });
        if (!marked.count) return false;
        const student = nameOf(row);
        await notify(tx, {
          event: "INBOX_SLA_BREACHED",
          title: `No reply to ${student}`,
          message: `${student}'s WhatsApp message has had no staff reply within the set time.`,
          branchId: row.branchId,
          context: { studentName: student, branchName: row.branch.name },
          link: `/inbox?c=${row.id}`,
          entity: { type: "Conversation", id: row.id },
          dedupeKey: slaDedupeKey(row.id),
        });
        await writeAudit(tx, {
          actorId: null,
          action: "CONVERSATION_SLA_BREACHED",
          entityType: "Client",
          entityId: row.clientId,
          branchId: row.branchId,
          metadata: { conversationId: row.id, lastStudentMessageAt: row.lastInboundAt?.toISOString() ?? null },
        });
        return true;
      });
      if (claimed) {
        alerted += 1;
        await publishInboxChange({ conversationId: row.id });
      }
    } catch (error) {
      logError("inbox.sla", error);
    }
  }
  return alerted;
}
