import "server-only";

import { notify, notificationTransaction } from "@/lib/notifications/notify";
import { prisma } from "@/lib/prisma";
import { settingsResolver } from "@/lib/settings/settings";
import { leadProfileLink } from "@/features/client-profile/links";

import { DOCUMENT_ALERT_STOP_STATUSES, OUTSTANDING_DOCUMENT_STATUSES } from "../document-config";
import { documentListText, officeOpen, reminderDueAt } from "../reminder-rules";
import { ensureChecklist } from "./checklist";

/**
 * Job tick: missing-document reminders (owner's rule).
 *  - Only converted leads whose application is still being prepared (not submitted / finished).
 *  - Only checklist items whose list item has "Alert when missing" on, still Waiting or Missing.
 *  - First reminder N days after the item started being tracked, then every N days
 *    (Settings → General → Documents, per branch). One reminder per application, not per item.
 *  - Filing: high priority + Filing badge. Reception of the branch and Admin: normal.
 *  - Sent only in the branch's office hours on working days (never at night or on Sunday).
 */
export async function sendDocumentReminders(now = new Date()) {
  const checklists = await createMissingChecklists();
  const reminded = await remindMissingDocuments(now);
  return { checklists, reminded };
}

const DAY_MS = 86_400_000;

/** Converted applications that never got a checklist (converted before this feature, or by an older path). */
async function createMissingChecklists(limit = 25) {
  const applications = await prisma.application.findMany({
    where: {
      status: { notIn: [...DOCUMENT_ALERT_STOP_STATUSES] },
      originatingLead: { status: "CONVERTED" },
      documents: { none: {} },
    },
    take: limit,
    select: { id: true },
  });
  let created = 0;
  for (const application of applications) {
    created += await prisma.$transaction((tx) => ensureChecklist(tx, application.id));
  }
  return created;
}

function studentName(client: { givenName: string | null; surname: string | null }) {
  return [client.givenName, client.surname].map((part) => part?.trim()).filter(Boolean).join(" ") || "A client";
}

async function remindMissingDocuments(now: Date, limit = 1000) {
  const settingsFor = await settingsResolver(["documents.alertEveryDays", "office.weeklyOff", "office.defaultShift"]);
  const rows = await prisma.applicationDocument.findMany({
    where: {
      status: { in: [...OUTSTANDING_DOCUMENT_STATUSES] },
      requirement: { alertWhenMissing: true },
      application: { status: { notIn: [...DOCUMENT_ALERT_STOP_STATUSES] }, originatingLead: { status: "CONVERTED" } },
      OR: [{ nextReminderAt: null }, { nextReminderAt: { lte: now } }],
    },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: { id: true, applicationId: true, trackingStartedAt: true, nextReminderAt: true },
  });

  const byApplication = new Map<string, typeof rows>();
  for (const row of rows) byApplication.set(row.applicationId, [...(byApplication.get(row.applicationId) ?? []), row]);

  let reminded = 0;
  for (const [applicationId, items] of byApplication) {
    const application = await prisma.application.findUnique({
      where: { id: applicationId },
      select: {
        branchId: true,
        clientId: true,
        applicationCode: true,
        branch: { select: { name: true } },
        client: { select: { givenName: true, surname: true } },
        originatingLead: { select: { id: true, leadCode: true } },
      },
    });
    if (!application?.originatingLead) continue;

    const settings = settingsFor(application.branchId);
    const everyDays = settings["documents.alertEveryDays"];
    const everyMs = everyDays * DAY_MS;
    const dueAt = (item: (typeof items)[number]) => reminderDueAt(item, everyDays);
    const due = items.some((item) => dueAt(item) <= now);

    if (!due) {
      // Not due yet: remember when it will be, so the next ticks skip these rows.
      await prisma.$transaction(
        items.filter((item) => !item.nextReminderAt).map((item) => prisma.applicationDocument.update({ where: { id: item.id }, data: { nextReminderAt: dueAt(item) } })),
      );
      continue;
    }
    // Due, but the office is closed: it goes out when the office opens.
    if (!officeOpen(now, { weeklyOff: settings["office.weeklyOff"], shift: settings["office.defaultShift"] })) continue;

    const lead = application.originatingLead;
    await notificationTransaction(async (tx) => {
      // All of this application's chased items, so the message lists everything still missing.
      const missing = await tx.applicationDocument.findMany({
        where: { applicationId, status: { in: [...OUTSTANDING_DOCUMENT_STATUSES] }, requirement: { alertWhenMissing: true } },
        orderBy: [{ requirement: { sortOrder: "asc" } }, { createdAt: "asc" }],
        select: { id: true, name: true },
      });
      if (missing.length === 0) return;

      const name = studentName(application.client);
      const list = documentListText(missing.map((item) => item.name));
      const common = {
        branchId: application.branchId,
        context: { studentName: name, leadCode: lead.leadCode, branchName: application.branch.name, detail: `${missing.length} document(s) missing` },
        link: leadProfileLink(application.clientId, lead.id, { tab: "documents" }),
        entity: { type: "Lead", id: lead.id },
        message: `Still missing for ${name}: ${list}.`,
      };
      // One row per person per application, refreshed each time (no pile of old reminders).
      await notify(tx, { ...common, event: "DOCUMENTS_MISSING_FILING", title: `Documents missing (${missing.length})`, dedupeKey: `documents-missing-filing:${applicationId}` });
      await notify(tx, { ...common, event: "DOCUMENTS_MISSING", title: `Collect documents (${missing.length})`, dedupeKey: `documents-missing:${applicationId}` });
      await tx.applicationDocument.updateMany({
        where: { id: { in: missing.map((item) => item.id) } },
        data: { lastReminderAt: now, nextReminderAt: new Date(now.getTime() + everyMs) },
      });
    });
    reminded += 1;
  }
  return reminded;
}
