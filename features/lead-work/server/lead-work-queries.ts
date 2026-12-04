import "server-only";

import type { Prisma } from "@/prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { buildSearchWhere, getOrderBy } from "@/features/clients/queries/lead-queries";

import { findTab, sectionWhere, tabWhere } from "../lead-work-filters";
import type { LeadWorkListQuery } from "../schemas";
import type { LeadWorkItem, LeadWorkListResponse } from "../types";
import { LEAD_WORK_CONFIG, OPEN_VISIT_STATUSES } from "../views";
import type { LeadWorkScope } from "./lead-work-access";

const activeAssignee = { where: { endedAt: null }, orderBy: { assignedAt: "desc" as const }, select: { type: true, assignedTo: { select: { id: true, name: true } } } };

/** One page of a work section + a count for every tab. No created-date limit: work queues show
 *  every lead still being worked, however old. */
export async function listLeadWork(query: LeadWorkListQuery, scope: LeadWorkScope): Promise<LeadWorkListResponse> {
  const tabs = LEAD_WORK_CONFIG[scope.view].tabs;
  const tab = findTab(scope.view, query.tab);
  const search = buildSearchWhere(query.search);
  const base: Prisma.LeadWhereInput = { AND: [sectionWhere(scope), ...(search ? [search] : [])] };
  const where: Prisma.LeadWhereInput = { AND: [base, tabWhere(tab)] };

  const [rows, total, ...tabCounts] = await prisma.$transaction([
    prisma.lead.findMany({
      where,
      select: {
        id: true,
        leadCode: true,
        status: true,
        source: true,
        createdAt: true,
        client: { select: { id: true, givenName: true, middleName: true, surname: true, phone: true } },
        originatedApplication: { select: { type: true, status: true } },
        registration: { select: { registeredAt: true } },
        assignments: activeAssignee,
        leadCallAttempts: { orderBy: { attemptedAt: "desc" }, take: 1, select: { outcome: true, attemptedAt: true } },
        leadVisits: {
          where: { status: { in: [...OPEN_VISIT_STATUSES] } },
          orderBy: { promisedAt: "asc" },
          take: 1,
          select: { id: true, promisedAt: true, status: true },
        },
        callTasks: {
          where: { type: "LEAD_CALLBACK", status: { in: ["OPEN", "IN_PROGRESS"] } },
          orderBy: { dueAt: "asc" },
          take: 1,
          select: { dueAt: true },
        },
      },
      orderBy: [getOrderBy(query.sortBy, query.sortOrder), { id: "asc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.lead.count({ where }),
    ...tabs.map((item) => prisma.lead.count({ where: { AND: [base, tabWhere(item)] } })),
  ]);

  const leads: LeadWorkItem[] = rows.map((lead) => {
    const name = [lead.client.givenName, lead.client.middleName, lead.client.surname].filter(Boolean).join(" ").trim();
    const person = (type: "TELECALLING" | "COUNSELLING") => lead.assignments.find((assignment) => assignment.type === type)?.assignedTo ?? null;
    const call = lead.leadCallAttempts[0];
    const visit = lead.leadVisits[0];
    return {
      id: lead.id,
      leadCode: lead.leadCode,
      clientId: lead.client.id,
      clientName: name || "Unnamed client",
      phone: lead.client.phone,
      status: lead.status,
      source: lead.source,
      createdAt: lead.createdAt.toISOString(),
      applicationType: lead.originatedApplication?.type ?? null,
      applicationStatus: lead.originatedApplication?.status ?? null,
      telecaller: person("TELECALLING"),
      counsellor: person("COUNSELLING"),
      lastCall: call ? { outcome: call.outcome, at: call.attemptedAt.toISOString() } : null,
      openVisit: visit ? { id: visit.id, promisedAt: visit.promisedAt.toISOString(), status: visit.status } : null,
      callbackAt: lead.callTasks[0]?.dueAt?.toISOString() ?? null,
      convertedAt: lead.registration?.registeredAt.toISOString() ?? null,
    };
  });

  return {
    leads,
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    counts: Object.fromEntries(tabs.map((item, index) => [item.key, tabCounts[index] ?? 0])),
    seesAll: scope.seesAll,
  };
}
