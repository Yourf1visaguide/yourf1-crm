import "server-only";

import { Prisma } from "@/prisma/generated/prisma/client";
import { LeadStatus } from "@/prisma/generated/prisma/enums";
import { prisma } from "@/lib/prisma";

import { NO_COUNSELLOR_WHERE } from "./lead-queries";

import type { LeadSummaryQuery } from "../schemas/lead-summary-schema";

export type LeadSummaryAccess = {
  userId: string;
  canReadAll: boolean;
  /** null = all branches (admin "All" mode); otherwise only this branch. */
  branchId: string | null;
};

function officeDateStart(value: string) {
  return new Date(`${value}T00:00:00.000+05:30`);
}

function officeDateEndExclusive(value: string) {
  const date = officeDateStart(value);
  date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

function buildAccessWhere(
  access: LeadSummaryAccess,
): Prisma.LeadWhereInput | undefined {
  if (access.canReadAll) {
    return undefined;
  }

  return {
    assignments: {
      some: {
        assignedToId: access.userId,
        endedAt: null,
      },
    },
  };
}

export async function getLeadSummary(
  query: LeadSummaryQuery,
  access: LeadSummaryAccess,
) {
  const createdAt = {
    gte: officeDateStart(query.from),
    lt: officeDateEndExclusive(query.to),
  };

  const accessWhere = buildAccessWhere(access);
  const branchWhere: Prisma.LeadWhereInput = access.branchId
    ? { branchId: access.branchId }
    : {};
  const baseWhere: Prisma.LeadWhereInput = {
    createdAt,
    ...branchWhere,
    ...(accessWhere ?? {}),
  };
  // Counsellor unassigned (Admin / Reception only): leads of this period that have no counsellor
  // yet, so Reception can find them and assign one. Rejected leads need nobody, so they are left out.
  const [total, converted, counsellorUnassigned] = await Promise.all([
    prisma.lead.count({ where: baseWhere }),
    prisma.lead.count({ where: { AND: [baseWhere, { status: LeadStatus.CONVERTED }] } }),
    access.canReadAll
      ? prisma.lead.count({
          where: { createdAt, ...branchWhere, ...NO_COUNSELLOR_WHERE },
        })
      : Promise.resolve(0),
  ]);
  const conversionRatePercent =
    total > 0 ? Number(((converted / total) * 100).toFixed(1)) : 0;

  return {
    total,
    converted,
    conversionRatePercent,
    counsellorUnassigned,
  };
}
