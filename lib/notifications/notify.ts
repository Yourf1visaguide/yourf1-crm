import "server-only";

import { REALTIME_EVENTS } from "@/lib/realtime/events";
import { publishToUsers } from "@/lib/realtime/publish";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/prisma/generated/prisma/client";
import { ROLES } from "@/prisma/generated/prisma/enums";

import { NOTIFICATION_EVENTS, type NotificationEventType } from "./catalogue";

type Db = Prisma.TransactionClient | typeof prisma;

// Queue each recipient once per transaction. A rollback discards the queue.
const pending = new WeakMap<Db, Set<string>>();

export async function notificationTransaction<T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { maxWait?: number; timeout?: number; isolationLevel?: Prisma.TransactionIsolationLevel },
): Promise<T> {
  const recipients = new Set<string>();
  const result = await prisma.$transaction(async (tx) => {
    pending.set(tx, recipients);
    try {
      return await work(tx);
    } finally {
      pending.delete(tx);
    }
  }, options);
  if (recipients.size) await publishToUsers([...recipients], REALTIME_EVENTS.notificationsChanged, {});
  return result;
}

async function notificationsSaved(db: Db, recipients: string[]) {
  const queue = pending.get(db);
  if (queue) {
    for (const id of recipients) queue.add(id);
  } else if (db === prisma) {
    await publishToUsers(recipients, REALTIME_EVENTS.notificationsChanged, {});
  }
}

export type NotificationContext = {
  studentName?: string | null;
  leadCode?: string | null;
  branchName?: string | null;
  amount?: string | null; // pre-formatted, e.g. "₹15,000"
  detail?: string | null; // short extra, e.g. "Passport", "Message delivery failed"
};

export type NotifyInput = {
  event: NotificationEventType;
  title: string;
  message: string;
  // Branch the event belongs to: role recipients must have access to it; badges follow it.
  branchId: string | null;
  // Person(s) the lead/task is assigned to (used when the rule includes the assignee).
  assigneeIds?: string[];
  // Whoever caused the event; never notified about their own action.
  actorId?: string | null;
  context?: NotificationContext;
  link?: string | null;
  entity?: { type: string; id: string } | null;
  dueAt?: Date | null;
  // Repeating problem (e.g. "integration:<id>"): refreshes one row per person instead of adding.
  dedupeKey?: string | null;
  // true = only the assignees (skip role and admin recipients), e.g. "your lead was reassigned".
  assigneesOnly?: boolean;
};

/** The rule in force for an event: the admin's override if saved, otherwise the default. */
export async function getEffectiveRule(event: NotificationEventType, db: Db = prisma) {
  const defaults = NOTIFICATION_EVENTS[event];
  const override = await db.notificationRule.findUnique({ where: { eventType: event } });
  return {
    enabled: override?.enabled ?? true,
    priority: override?.priority ?? defaults.priority,
    category: override?.category ?? defaults.category,
    recipientRoles: override?.recipientRoles ?? [...defaults.recipientRoles],
    includeAssignee: override?.includeAssignee ?? defaults.includeAssignee,
    includeAdmins: override?.includeAdmins ?? defaults.includeAdmins,
    surfaces: override?.surfaces ?? (defaults.section ? (["BELL", "SIDEBAR"] as const) : (["BELL"] as const)),
  };
}

/**
 * Creates one notification PER RECIPIENT (read/archived state is personal).
 * Use notificationTransaction for writes that call notify so live updates follow commit.
 * Returns how many people were notified.
 */
export async function notify(db: Db, input: NotifyInput): Promise<number> {
  const rule = await getEffectiveRule(input.event, db);
  if (!rule.enabled) return 0;

  const recipients = await resolveRecipients(db, input, rule);
  if (recipients.length === 0) return 0;

  const definition = NOTIFICATION_EVENTS[input.event];
  const data = {
    type: input.event,
    category: rule.category,
    section: definition.section,
    priority: rule.priority,
    surfaces: [...rule.surfaces],
    title: input.title.slice(0, 200),
    message: input.message.slice(0, 500),
    context: (input.context ?? undefined) as Prisma.InputJsonValue | undefined,
    link: input.link ?? null,
    dueAt: input.dueAt ?? null,
    branchId: input.branchId,
    entityType: input.entity?.type ?? null,
    entityId: input.entity?.id ?? null,
  };

  if (!input.dedupeKey) {
    await db.notification.createMany({ data: recipients.map((userId) => ({ ...data, userId })) });
    await notificationsSaved(db, recipients);
    return recipients.length;
  }

  // Same problem again: bring each person's single row back to the top as unread.
  const dedupeKey = input.dedupeKey;
  for (const userId of recipients) {
    await db.notification.upsert({
      where: { userId_dedupeKey: { userId, dedupeKey } },
      create: { ...data, userId, dedupeKey },
      update: { ...data, readAt: null, archivedAt: null, createdAt: new Date() },
    });
  }
  await notificationsSaved(db, recipients);
  return recipients.length;
}

/** A repeating problem was fixed (e.g. integration healthy again): clear everyone's copy. */
export async function resolveNotification(db: Db, dedupeKey: string) {
  const now = new Date();
  await db.notification.updateMany({
    where: { dedupeKey, archivedAt: null },
    data: { readAt: now, archivedAt: now, resolvedAt: now },
  });
}

async function resolveRecipients(
  db: Db,
  input: NotifyInput,
  rule: Awaited<ReturnType<typeof getEffectiveRule>>,
): Promise<string[]> {
  const ids = new Set<string>();

  if (rule.includeAssignee && input.assigneeIds?.length) {
    const assignees = await db.user.findMany({
      where: { id: { in: input.assigneeIds }, isActive: true },
      select: { id: true },
    });
    assignees.forEach((user) => ids.add(user.id));
  }

  if (input.assigneesOnly) {
    if (input.actorId) ids.delete(input.actorId);
    return [...ids];
  }

  if (rule.recipientRoles.length > 0) {
    const roleUsers = await db.user.findMany({
      where: {
        isActive: true,
        roles: { hasSome: rule.recipientRoles },
        // Only people who work in that branch (primary or extra access).
        ...(input.branchId
          ? { OR: [{ branchId: input.branchId }, { branchAccesses: { some: { branchId: input.branchId } } }] }
          : {}),
      },
      select: { id: true },
    });
    roleUsers.forEach((user) => ids.add(user.id));
  }

  if (rule.includeAdmins) {
    const admins = await db.user.findMany({ where: { isActive: true, roles: { has: ROLES.ADMIN } }, select: { id: true } });
    admins.forEach((user) => ids.add(user.id));
  }

  if (input.actorId) ids.delete(input.actorId);
  return [...ids];
}
