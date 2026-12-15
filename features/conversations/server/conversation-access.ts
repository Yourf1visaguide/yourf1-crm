import "server-only";

import type { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { prisma } from "@/lib/prisma";
import { assertCanAccessBranch, hasPermission } from "@/lib/auth/branch-access";
import { requirePermission } from "@/lib/auth/require-permission";
import { resolveRequestBranchContext } from "@/lib/auth/resolve-branch-context";
import type { Prisma } from "@/prisma/generated/prisma/client";

import { departmentsOf, type RouteDepartment } from "../routing";

type Actor = Awaited<ReturnType<typeof requirePermission>>;

export type ConversationAccess = {
  actor: Actor;
  // false = only conversations assigned to the actor and/or routed to their department.
  canReadAll: boolean;
  readsAssigned: boolean;
  // Filing / Teaching / Finance: chats routed to these departments (internal notes only).
  departments: RouteDepartment[];
  canReply: boolean; // message the student (and tag the chat)
  canRoute: boolean; // route to a department / clear the routing
};

const READ_PERMISSIONS = ["CONVERSATION_READ_ALL", "CONVERSATION_READ_ASSIGNED", "CONVERSATION_READ_ROUTED"] as const;

/** Signed-in user with any inbox read permission. */
async function requireConversationReader(): Promise<ConversationAccess> {
  let actor: Actor | null = null;
  for (const permission of READ_PERMISSIONS) {
    try {
      actor = await requirePermission(permission);
      break;
    } catch (error) {
      const last = permission === READ_PERMISSIONS[READ_PERMISSIONS.length - 1];
      if (!(error instanceof ApiError) || error.code !== "FORBIDDEN" || last) throw error;
    }
  }
  if (!actor) throw new ApiError("FORBIDDEN", "You do not have permission to perform this action", 403);
  const has = (permission: Parameters<typeof hasPermission>[1]) => hasPermission(actor.roles, permission);
  return {
    actor,
    canReadAll: has("CONVERSATION_READ_ALL"),
    readsAssigned: has("CONVERSATION_READ_ASSIGNED"),
    departments: has("CONVERSATION_READ_ROUTED") ? departmentsOf(actor.roles) : [],
    canReply: has("CONVERSATION_REPLY"),
    canRoute: has("CONVERSATION_ROUTE"),
  };
}

/** Which conversations this person may see (on top of the branch check). */
export function conversationScopeWhere(access: Pick<ConversationAccess, "actor" | "canReadAll" | "readsAssigned" | "departments">): Prisma.ConversationWhereInput {
  if (access.canReadAll) return {};
  const or: Prisma.ConversationWhereInput[] = [];
  if (access.readsAssigned) or.push(assignedToUserWhere(access.actor.id));
  if (access.departments.length) or.push({ assignedDepartment: { in: access.departments } });
  // No scope at all: match nothing.
  return or.length ? { OR: or } : { id: { in: [] } };
}

/** "Assigned to me": the conversation, its lead, or any lead of its client is assigned to the user. */
export function assignedToUserWhere(userId: string): Prisma.ConversationWhereInput {
  const activeAssignment = { some: { assignedToId: userId, endedAt: null } };
  return {
    OR: [
      { assignedToId: userId },
      { lead: { assignments: activeAssignment } },
      { client: { leads: { some: { assignments: activeAssignment } } } },
    ],
  };
}

/** For the list: branch from the selector header + assignment scope. */
export async function requireConversationListAccess(request: NextRequest) {
  const access = await requireConversationReader();
  const branchContext = await resolveRequestBranchContext(request, access.actor);

  const where: Prisma.ConversationWhereInput = {
    ...(branchContext.branchIds ? { branchId: { in: branchContext.branchIds } } : {}),
    ...conversationScopeWhere(access),
  };

  return { ...access, where, branchContext };
}

/**
 * For one conversation: checks the conversation's OWN branch (not just the selected one) and,
 * for assigned-only users, the assignment. Anything not allowed looks like "not found".
 */
export async function requireConversationAccess(conversationId: string, mode: "read" | "reply" | "note" | "route") {
  const access = await requireConversationReader();
  const notFound = new ApiError("NOT_FOUND", "Conversation not found.", 404);

  if (mode === "reply" && !access.canReply) {
    throw new ApiError("FORBIDDEN", "You are not allowed to reply to conversations.", 403);
  }
  if (mode === "route" && !access.canRoute) {
    throw new ApiError("FORBIDDEN", "Only Reception and Admin route chats to a department.", 403);
  }

  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, ...conversationScopeWhere(access) },
    select: { id: true, branchId: true, clientId: true, branch: { select: { isActive: true } } },
  });
  if (!conversation) throw notFound;

  try {
    assertCanAccessBranch(access.actor, conversation.branchId);
  } catch {
    throw notFound;
  }

  // Inactive branch = read-only for everyone.
  if (mode !== "read" && !conversation.branch.isActive) {
    throw new ApiError("BRANCH_READ_ONLY", "This branch is inactive. Its data is read-only.", 403);
  }

  return { ...access, conversation };
}
