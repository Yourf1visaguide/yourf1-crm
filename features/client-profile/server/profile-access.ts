import "server-only";

import type { Prisma } from "@/prisma/generated/prisma/client";
import { ApiError } from "@/lib/api-error";
import { getAccessibleBranchIds, hasPermission } from "@/lib/auth/branch-access";
import type { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/require-permission";
import { prisma } from "@/lib/prisma";

import { canViewLead, type LeadForAccess, type Viewer } from "../rules";

type Db = Prisma.TransactionClient | typeof prisma;

export const accessLeadSelect = {
  id: true,
  leadCode: true,
  status: true,
  source: true,
  branchId: true,
  createdAt: true,
  previousLeadId: true,
  assignments: {
    where: { endedAt: null },
    select: { type: true, assignedToId: true, assignedAt: true, assignedTo: { select: { id: true, name: true, email: true, username: true } } },
  },
  originatedApplication: { select: { id: true, status: true, type: true, teachingEnrollment: { select: { id: true, status: true } } } },
} satisfies Prisma.LeadSelect;

export type AccessLead = Prisma.LeadGetPayload<{ select: typeof accessLeadSelect }>;

function forAccess(lead: AccessLead, clientBranchId: string | null): LeadForAccess {
  return {
    id: lead.id,
    status: lead.status,
    branchId: lead.branchId ?? clientBranchId,
    assignments: lead.assignments.map((row) => ({ type: row.type, assignedToId: row.assignedToId })),
  };
}

async function loadClientLeads(db: Db, clientId: string) {
  return db.client.findUnique({
    where: { id: clientId },
    select: { id: true, branchId: true, branch: { select: { id: true, name: true, isActive: true } }, leads: { select: accessLeadSelect, orderBy: { createdAt: "asc" } } },
  });
}

/**
 * Opens a client profile for the signed-in person. Returns only the leads they may see.
 * Not allowed = "not found" (never reveals that the client exists).
 */
export async function requireProfileAccess(clientId: string, permission: Permission = "CLIENT_PROFILE_READ", db: Db = prisma) {
  const actor = await requirePermission(permission);
  if (!hasPermission(actor.roles, "CLIENT_PROFILE_READ")) throw new ApiError("FORBIDDEN", "You do not have permission to open client profiles.", 403);
  const client = await loadClientLeads(db, clientId);
  if (!client) throw new ApiError("NOT_FOUND", "Client not found.", 404);

  const viewer: Viewer = { id: actor.id, roles: actor.roles };
  const accessible = getAccessibleBranchIds(actor);
  const visibleLeads = client.leads.filter((lead) => canViewLead(viewer, accessible, forAccess(lead, client.branchId)));
  if (visibleLeads.length === 0) throw new ApiError("NOT_FOUND", "Client not found.", 404);

  return { actor, viewer, client, visibleLeads, allLeads: client.leads };
}

/** Writes: the client's branch must be active (inactive branches are read-only). */
export function assertProfileWritable(client: { branch: { isActive: boolean } | null }) {
  if (client.branch && !client.branch.isActive) {
    throw new ApiError("BRANCH_READ_ONLY", "This branch is inactive. Its data is read-only.", 403);
  }
}

/** Can another person open this client's profile? (Used to validate @mentions and follow-up assignees.) */
export async function usersWhoCanOpen(db: Db, clientId: string, userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const [client, users] = await Promise.all([
    loadClientLeads(db, clientId),
    db.user.findMany({
      where: { id: { in: userIds }, isActive: true },
      select: { id: true, roles: true, branchId: true, branchAccesses: { select: { branchId: true } } },
    }),
  ]);
  if (!client) return new Set();
  const allowed = new Set<string>();
  for (const user of users) {
    const viewer: Viewer = { id: user.id, roles: user.roles };
    const accessible = getAccessibleBranchIds(user);
    if (client.leads.some((lead) => canViewLead(viewer, accessible, forAccess(lead, client.branchId)))) allowed.add(user.id);
  }
  return allowed;
}
