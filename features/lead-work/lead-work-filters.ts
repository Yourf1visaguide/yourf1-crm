import type { Prisma } from "@/prisma/generated/prisma/client";

import { LEAD_WORK_CONFIG, OPEN_VISIT_STATUSES, type LeadWorkTab, type LeadWorkView } from "./views";

/**
 * Pure where-builders for the work sections (no database calls, so they are unit-tested).
 * `scope` comes from requireLeadWorkAccess(), never from the request.
 */
export type ScopeInput = { view: LeadWorkView; userId: string; seesAll: boolean; branchId: string | null };

/** The leads this person may see in this section. */
export function sectionWhere(scope: ScopeInput): Prisma.LeadWhereInput {
  const conditions: Prisma.LeadWhereInput[] = [];
  if (scope.branchId) conditions.push({ branchId: scope.branchId });

  if (scope.view === "filing") {
    // Every converted lead of the branch (filing works for the whole branch).
    conditions.push({ status: "CONVERTED" });
  } else {
    // An active assignment of this type: mine, or anyone's for an admin. The telecalling
    // assignment stays active after a counsellor is assigned, so the telecaller keeps seeing it.
    const type = scope.view === "telecalling" ? "TELECALLING" : "COUNSELLING";
    conditions.push({
      assignments: { some: { type, endedAt: null, ...(scope.seesAll ? {} : { assignedToId: scope.userId }) } },
    });
  }

  return { AND: conditions };
}

export function tabWhere(tab: LeadWorkTab): Prisma.LeadWhereInput {
  if (tab.leadStatus) return { status: { in: [...tab.leadStatus] } };
  if (tab.openVisit) return { leadVisits: { some: { status: { in: [...OPEN_VISIT_STATUSES] } } } };
  if (tab.openCallback) return { callTasks: { some: { type: "LEAD_CALLBACK", status: { in: ["OPEN", "IN_PROGRESS"] } } } };
  if (tab.applicationStatus) return { originatedApplication: { is: { status: { in: [...tab.applicationStatus] } } } };
  return {};
}

export function findTab(view: LeadWorkView, key: string): LeadWorkTab {
  const tabs = LEAD_WORK_CONFIG[view].tabs;
  return tabs.find((tab) => tab.key === key) ?? tabs[0];
}
