import "server-only";

import { ApiError } from "@/lib/api-error";
import { isAdmin } from "@/lib/auth/admin-guard";
import { getAccessibleBranchIds } from "@/lib/auth/branch-access";
import { requirePermission } from "@/lib/auth/require-permission";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/prisma/generated/prisma/client";
import { ROLES } from "@/prisma/generated/prisma/enums";
import { personHandle } from "@/features/activity/describe";

import type { ChatPerson } from "../schemas";

/**
 * Who may chat with whom (owner's rule, 7 Dec):
 *  - Admin ↔ everyone (active accounts).
 *  - Everyone else ↔ colleagues who share a branch (primary branch or extra branch access).
 * The same rule decides who sees whom online (lib/realtime/presence.ts).
 */

export type ChatActor = Awaited<ReturnType<typeof requireChatUser>>;

export async function requireChatUser() {
  const actor = await requirePermission("CHAT_USE");
  const branches = getAccessibleBranchIds(actor);
  // "Sees everyone" = Admin, or anyone with access to every branch.
  const everyone = isAdmin(actor.roles) || branches === null;
  return { ...actor, chatBranches: branches ?? [], seesEveryone: everyone };
}

export const chatPersonSelect = {
  id: true,
  name: true,
  email: true,
  username: true,
  roles: true,
  branch: { select: { name: true } },
} satisfies Prisma.UserSelect;

type PersonRow = Prisma.UserGetPayload<{ select: typeof chatPersonSelect }>;

export function toChatPerson(row: PersonRow): ChatPerson {
  return { id: row.id, name: row.name, handle: personHandle(row), role: row.roles[0] ?? null, branchName: row.branch?.name ?? null };
}

/** The people this person may chat with (active only, never themselves). */
export function chatPartnersWhere(actor: ChatActor): Prisma.UserWhereInput {
  const base: Prisma.UserWhereInput = { isActive: true, employee: { isNot: { employmentStatus: { in: ["INACTIVE", "TERMINATED"] } } }, id: { not: actor.id } };
  if (actor.seesEveryone) return base;
  return {
    ...base,
    OR: [
      { roles: { has: ROLES.ADMIN } },
      { branchId: { in: actor.chatBranches } },
      { branchAccesses: { some: { branchId: { in: actor.chatBranches } } } },
    ],
  };
}

/** One partner, or "not found" if this person may not chat with them. */
export async function requireChatPartner(actor: ChatActor, partnerId: string) {
  const partner = await prisma.user.findFirst({ where: { AND: [{ id: partnerId }, chatPartnersWhere(actor)] }, select: chatPersonSelect });
  if (!partner) throw new ApiError("NOT_FOUND", "This person is not available for chat.", 404);
  return partner;
}

/** Conversations store the pair sorted, so one pair = one conversation. */
export function sortedPair(a: string, b: string) {
  return a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a };
}
