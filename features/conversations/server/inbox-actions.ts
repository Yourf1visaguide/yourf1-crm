import "server-only";

import { isAdmin } from "@/lib/auth/admin-guard";
import { hasPermission } from "@/lib/auth/branch-access";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/prisma/generated/prisma/client";
import type { ROLES } from "@/prisma/generated/prisma/enums";
import type { InboxAction } from "@/features/action-center/types";

import { ROUTE_DEPARTMENTS, ROUTE_DEPARTMENT_LABEL, departmentsOf, isRouteDepartment } from "../routing";

/**
 * Action center → Inbox (15 Dec), worked out live; items leave when the work is done.
 *  - "Answer Reception": chats routed to my department (Filing / Teaching / Finance) that nobody
 *    of the department has answered with an internal note yet. Admin sees all of them.
 *  - "Student waiting": chats past the reply time (no staff reply). Admin only.
 */

type Actor = { id: string; roles: ROLES[] };

const LIMIT = 200;

export function seesInboxActions(actor: Pick<Actor, "roles">) {
  return isAdmin(actor.roles) || hasPermission(actor.roles, "CONVERSATION_READ_ROUTED");
}

function wheres(actor: Actor, branchIds: string[] | null) {
  const admin = isAdmin(actor.roles);
  const branch: Prisma.ConversationWhereInput = branchIds ? { branchId: { in: branchIds } } : {};
  const departments = admin ? [...ROUTE_DEPARTMENTS] : departmentsOf(actor.roles);
  return {
    routed: departments.length ? ({ ...branch, assignedDepartment: { in: departments }, routeAnsweredAt: null } satisfies Prisma.ConversationWhereInput) : null,
    overdue: admin ? ({ ...branch, slaBreachedAt: { not: null }, status: { not: "CLOSED" } } satisfies Prisma.ConversationWhereInput) : null,
  };
}

const studentName = (row: { contactName: string | null; contactPhone: string | null; client: { givenName: string | null; surname: string | null } }) =>
  [row.client.givenName, row.client.surname].filter(Boolean).join(" ").trim() || row.contactName || row.contactPhone || "WhatsApp user";

export async function loadInboxActions(actor: Actor, branchIds: string[] | null): Promise<InboxAction[]> {
  if (!seesInboxActions(actor)) return [];
  const where = wheres(actor, branchIds);
  const select = {
    id: true,
    contactName: true,
    contactPhone: true,
    assignedDepartment: true,
    assignedAt: true,
    lastInboundAt: true,
    slaDueAt: true,
    branch: { select: { name: true } },
    client: { select: { givenName: true, surname: true } },
    routedBy: { select: { name: true } },
    notes: { where: { routedTo: { not: null } }, orderBy: { createdAt: "desc" }, take: 1, select: { body: true } },
  } satisfies Prisma.ConversationSelect;

  const [routed, overdue] = await Promise.all([
    where.routed ? prisma.conversation.findMany({ where: where.routed, orderBy: { assignedAt: "asc" }, take: LIMIT, select }) : [],
    where.overdue ? prisma.conversation.findMany({ where: where.overdue, orderBy: { slaDueAt: "asc" }, take: LIMIT, select }) : [],
  ]);

  const items: InboxAction[] = [];
  for (const row of routed) {
    if (!isRouteDepartment(row.assignedDepartment)) continue;
    const question = row.notes[0]?.body ?? "";
    items.push({
      id: `routed:${row.id}`,
      kind: "routed",
      student: studentName(row),
      department: ROUTE_DEPARTMENT_LABEL[row.assignedDepartment],
      text: question.length > 200 ? `${question.slice(0, 200)}…` : question,
      by: row.routedBy?.name ?? null,
      since: (row.assignedAt ?? new Date()).toISOString(),
      branchName: row.branch.name,
      link: `/inbox?c=${row.id}`,
    });
  }
  for (const row of overdue) {
    items.push({
      id: `overdue:${row.id}`,
      kind: "reply_overdue",
      student: studentName(row),
      department: null,
      text: null,
      by: null,
      since: (row.lastInboundAt ?? row.slaDueAt ?? new Date()).toISOString(),
      branchName: row.branch.name,
      link: `/inbox?c=${row.id}`,
    });
  }
  return items;
}

/** Sidebar number (counts only). */
export async function countInboxActions(actor: Actor, branchIds: string[] | null): Promise<number> {
  if (!seesInboxActions(actor)) return 0;
  const where = wheres(actor, branchIds);
  const [routed, overdue] = await Promise.all([
    where.routed ? prisma.conversation.count({ where: where.routed }) : 0,
    where.overdue ? prisma.conversation.count({ where: where.overdue }) : 0,
  ]);
  return routed + overdue;
}
