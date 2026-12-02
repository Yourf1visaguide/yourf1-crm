import "server-only";

import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/audit";
import { NOTIFICATION_EVENTS, type NotificationEventType } from "@/lib/notifications/catalogue";
import { getEffectiveRule } from "@/lib/notifications/notify";
import { ROLES } from "@/prisma/generated/prisma/enums";

export const notificationRuleInputSchema = z
  .object({
    enabled: z.boolean(),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]),
    recipientRoles: z.array(z.enum(ROLES)).max(20),
    includeAssignee: z.boolean(),
    includeAdmins: z.boolean(),
  })
  .strict();

export type NotificationRuleInput = z.infer<typeof notificationRuleInputSchema>;

export type NotificationRuleView = NotificationRuleInput & {
  eventType: NotificationEventType;
  label: string;
  description: string;
  category: string;
  available: boolean;
  // true = an admin changed the default.
  customised: boolean;
};

/** Every event with the rule in force (admin override or default). */
export async function listNotificationRules(): Promise<NotificationRuleView[]> {
  const overrides = new Set((await prisma.notificationRule.findMany({ select: { eventType: true } })).map((row) => row.eventType));

  return Promise.all(
    (Object.keys(NOTIFICATION_EVENTS) as NotificationEventType[]).map(async (eventType) => {
      const definition = NOTIFICATION_EVENTS[eventType];
      const rule = await getEffectiveRule(eventType);
      return {
        eventType,
        label: definition.label,
        description: definition.description,
        category: rule.category,
        available: definition.available,
        customised: overrides.has(eventType),
        enabled: rule.enabled,
        priority: rule.priority,
        recipientRoles: [...rule.recipientRoles],
        includeAssignee: rule.includeAssignee,
        includeAdmins: rule.includeAdmins,
      };
    }),
  );
}

/** Saves an admin's rule for one event (audited, never contains personal data). */
export async function saveNotificationRule(eventType: NotificationEventType, input: NotificationRuleInput, actorId: string) {
  const before = await getEffectiveRule(eventType);

  await prisma.$transaction(async (tx) => {
    await tx.notificationRule.upsert({
      where: { eventType },
      create: { eventType, category: NOTIFICATION_EVENTS[eventType].category, ...input, updatedById: actorId },
      update: { ...input, updatedById: actorId },
    });

    await writeAudit(tx, {
      actorId,
      action: "NOTIFICATION_RULE_UPDATED",
      entityType: "NotificationRule",
      entityId: eventType,
      branchId: null, // organisation-wide setting
      metadata: {
        before: {
          enabled: before.enabled,
          priority: before.priority,
          recipientRoles: [...before.recipientRoles],
          includeAssignee: before.includeAssignee,
          includeAdmins: before.includeAdmins,
        },
        after: input,
      },
    });
  });
}
