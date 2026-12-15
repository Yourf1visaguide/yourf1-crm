import "server-only";

import { isAdmin } from "@/lib/auth/admin-guard";
import { hasPermission } from "@/lib/auth/branch-access";
import { prisma } from "@/lib/prisma";
import { settingsResolver } from "@/lib/settings/settings";
import type { ROLES } from "@/prisma/generated/prisma/enums";
import { leadProfileLink } from "@/features/client-profile/links";
import type { CounsellingAction } from "@/features/action-center/types";

import { CHECK_IN_STATUSES, checkInDueAt } from "../check-in";

/**
 * Counselling check-ins (user's rule, 15 Dec), worked out live: nothing is stored.
 *  - Starts when a counsellor is assigned (Reception / Admin). No counsellor → no check-in.
 *  - Due "counselling.checkInAfterHours" (48 by default) after the assignment or the last status
 *    change, whichever is later; weekly off days are skipped.
 *  - The counsellor answers: Start counselling / Continue (restarts the clock), Mark cold, Reject
 *    or Convert (these end it). A new counsellor starts a new clock.
 * Counsellor: own leads. Admin: everyone's (to see who is behind).
 */

type Actor = { id: string; roles: ROLES[] };

const LIMIT = 1000;

const nameOf = (client: { givenName: string | null; middleName: string | null; surname: string | null }) =>
  [client.givenName, client.middleName, client.surname].map((part) => part?.trim()).filter(Boolean).join(" ") || "Unnamed client";

export function seesCounsellingCheckIns(actor: Pick<Actor, "roles">) {
  return isAdmin(actor.roles) || hasPermission(actor.roles, "COUNSELLING_READ");
}

export async function loadCounsellingCheckIns(actor: Actor, branchIds: string[] | null, now = new Date()): Promise<CounsellingAction[]> {
  if (!seesCounsellingCheckIns(actor)) return [];
  const admin = isAdmin(actor.roles);

  const [settingsFor, leads] = await Promise.all([
    settingsResolver(["counselling.checkInAfterHours", "office.weeklyOff"]),
    prisma.lead.findMany({
      where: {
        status: { in: [...CHECK_IN_STATUSES] },
        ...(branchIds ? { branchId: { in: branchIds } } : {}),
        assignments: { some: { type: "COUNSELLING", endedAt: null, ...(admin ? {} : { assignedToId: actor.id }) } },
      },
      take: LIMIT,
      select: {
        id: true,
        leadCode: true,
        status: true,
        branchId: true,
        client: { select: { id: true, givenName: true, middleName: true, surname: true } },
        originatedApplication: { select: { type: true } },
        assignments: {
          where: { type: "COUNSELLING", endedAt: null },
          orderBy: { assignedAt: "desc" },
          take: 1,
          select: { assignedAt: true, assignedToId: true, assignedTo: { select: { name: true } } },
        },
        statusHistory: { orderBy: { changedAt: "desc" }, take: 1, select: { changedAt: true } },
      },
    }),
  ]);

  const items: CounsellingAction[] = [];
  for (const lead of leads) {
    const assignment = lead.assignments[0];
    if (!assignment) continue;
    const lastChange = lead.statusHistory[0]?.changedAt;
    const since = lastChange && lastChange > assignment.assignedAt ? lastChange : assignment.assignedAt;
    const settings = settingsFor(lead.branchId);
    const dueAt = checkInDueAt(since, settings["counselling.checkInAfterHours"], settings["office.weeklyOff"]);
    if (dueAt > now) continue;
    const mine = assignment.assignedToId === actor.id;
    items.push({
      leadId: lead.id,
      clientName: nameOf(lead.client),
      leadCode: lead.leadCode,
      status: lead.status as CounsellingAction["status"],
      applicationType: lead.originatedApplication?.type ?? null,
      since: since.toISOString(),
      dueAt: dueAt.toISOString(),
      assignee: mine ? null : assignment.assignedTo.name,
      canAct: mine,
      link: leadProfileLink(lead.client.id, lead.id),
    });
  }
  // Longest waiting first.
  return items.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}
