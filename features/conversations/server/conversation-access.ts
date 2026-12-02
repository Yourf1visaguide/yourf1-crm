import "server-only";

import type { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { prisma } from "@/lib/prisma";
import { assertCanAccessBranch, hasPermission } from "@/lib/auth/branch-access";
import { requirePermission } from "@/lib/auth/require-permission";
import { resolveRequestBranchContext } from "@/lib/auth/resolve-branch-context";
import type { Prisma } from "@/prisma/generated/prisma/client";

type Actor = Awaited<ReturnType<typeof requirePermission>>;

export type ConversationAccess = {
  actor: Actor;
  // false = only conversations whose lead/conversation is assigned to the actor.
  canReadAll: boolean;
  canReply: boolean;
};

/** Signed-in user with CONVERSATION_READ_ALL or CONVERSATION_READ_ASSIGNED. */
async function requireConversationReader(): Promise<ConversationAccess> {
  let actor: Actor;
  let canReadAll = true;
  try {
    actor = await requirePermission("CONVERSATION_READ_ALL");
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "FORBIDDEN") throw error;
    actor = await requirePermission("CONVERSATION_READ_ASSIGNED");
    canReadAll = false;
  }
  return { actor, canReadAll, canReply: hasPermission(actor.roles, "CONVERSATION_REPLY") };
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
    ...(access.canReadAll ? {} : assignedToUserWhere(access.actor.id)),
  };

  return { ...access, where, branchContext };
}

/**
 * For one conversation: checks the conversation's OWN branch (not just the selected one) and,
 * for assigned-only users, the assignment. Anything not allowed looks like "not found".
 */
export async function requireConversationAccess(conversationId: string, mode: "read" | "reply") {
  const access = await requireConversationReader();
  const notFound = new ApiError("NOT_FOUND", "Conversation not found.", 404);

  if (mode === "reply" && !access.canReply) {
    throw new ApiError("FORBIDDEN", "You are not allowed to reply to conversations.", 403);
  }

  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, ...(access.canReadAll ? {} : assignedToUserWhere(access.actor.id)) },
    select: { id: true, branchId: true, clientId: true, branch: { select: { isActive: true } } },
  });
  if (!conversation) throw notFound;

  try {
    assertCanAccessBranch(access.actor, conversation.branchId);
  } catch {
    throw notFound;
  }

  // Inactive branch = read-only for everyone.
  if (mode === "reply" && !conversation.branch.isActive) {
    throw new ApiError("BRANCH_READ_ONLY", "This branch is inactive. Its data is read-only.", 403);
  }

  return { ...access, conversation };
}
