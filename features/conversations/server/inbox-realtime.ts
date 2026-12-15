import "server-only";

import { canUseAccount } from "@/lib/auth/account-status";
import { getAccessibleBranchIds, hasPermission } from "@/lib/auth/branch-access";
import { ROLE_PERMISSIONS } from "@/lib/auth/role-permission-mapping";
import { logError } from "@/lib/log-error";
import { prisma } from "@/lib/prisma";
import { REALTIME_EVENTS, type InboxChangedEvent } from "@/lib/realtime/events";
import { publishToUsers } from "@/lib/realtime/publish";
import { validSecret } from "@/lib/realtime/ticket";
import { ROLES } from "@/prisma/generated/prisma/enums";

import { departmentsOf, isRouteDepartment } from "../routing";

const readerRoles = Object.values(ROLES).filter((role) =>
  ROLE_PERMISSIONS[role].includes("CONVERSATION_READ_ALL") || ROLE_PERMISSIONS[role].includes("CONVERSATION_READ_ASSIGNED") ||
  ROLE_PERMISSIONS[role].includes("CONVERSATION_READ_ROUTED"),
);

type Target = { conversationId: string } | { messageId: string };

/** Call after the write commits. The normal inbox API still authorizes every fetch. */
export async function publishInboxChange(target: Target, scope: InboxChangedEvent["scope"] = "conversation") {
  if (!validSecret(process.env.REALTIME_SECRET)) return;

  try {
    const conversation = await prisma.conversation.findFirst({
      where: "conversationId" in target ? { id: target.conversationId } : { messages: { some: { id: target.messageId } } },
      select: { id: true, branchId: true, assignedToId: true, leadId: true, clientId: true, assignedDepartment: true },
    });
    if (!conversation) return;

    const users = await prisma.user.findMany({
      where: { roles: { hasSome: readerRoles }, isActive: true },
      select: {
        id: true, roles: true, branchId: true, isActive: true,
        branch: { select: { isActive: true } },
        branchAccesses: { select: { branchId: true } },
        employee: { select: { employmentStatus: true } },
        leadAssignedTo: {
          where: { endedAt: null, OR: [
            { lead: { clientId: conversation.clientId } },
            ...(conversation.leadId ? [{ leadId: conversation.leadId }] : []),
          ] },
          take: 1, select: { id: true },
        },
      },
    });

    const recipients = users.filter((user) => {
      if (!canUseAccount(user) || (user.branch?.isActive === false && !user.roles.includes("ADMIN"))) return false;
      const branches = getAccessibleBranchIds(user);
      if (branches && !branches.includes(conversation.branchId)) return false;
      const routed = conversation.assignedDepartment;
      return hasPermission(user.roles, "CONVERSATION_READ_ALL") ||
        (hasPermission(user.roles, "CONVERSATION_READ_ASSIGNED") &&
          (user.id === conversation.assignedToId || user.leadAssignedTo.length > 0)) ||
        (hasPermission(user.roles, "CONVERSATION_READ_ROUTED") && isRouteDepartment(routed) && departmentsOf(user.roles).includes(routed));
    }).map((user) => user.id);
    for (let offset = 0; offset < recipients.length; offset += 200) {
      await publishToUsers(recipients.slice(offset, offset + 200), REALTIME_EVENTS.inboxChanged, { conversationId: conversation.id, scope });
    }
  } catch (error) {
    logError("inbox.publish", error);
  }
}
