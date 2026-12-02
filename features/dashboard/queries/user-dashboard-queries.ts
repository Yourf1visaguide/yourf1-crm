import "server-only";

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/prisma/generated/prisma/client";

type GetUserDashboardParams = {
  from: Date;
  toExclusive: Date;
  /** Selected branch; null = all branches. */
  branchId?: string | null;
  /** Branches the viewer may see (null = all). Same restriction as the employee table. */
  accessibleBranchIds?: string[] | null;
};

function calculatePercentageChange(
  current: number,
  previous: number,
): number | null {
  if (previous === 0) {
    return null;
  }

  return Number(
    (((current - previous) / previous) * 100).toFixed(1),
  );
}

export async function getUserDashboard({
  from,
  toExclusive,
  branchId = null,
  accessibleBranchIds = null,
}: GetUserDashboardParams) {
  const periodDurationMs =
    toExclusive.getTime() - from.getTime();

  const previousFrom = new Date(
    from.getTime() - periodDurationMs,
  );

  const previousToExclusive = from;

  // Same rules as the employee table (employee-queries.ts), so cards and table agree:
  // works in the selected branch (primary or additional access) AND the person's primary
  // branch is one the viewer may see.
  const branchWhere: Prisma.UserWhereInput = {
    AND: [
      branchId ? { OR: [{ branchId }, { branchAccesses: { some: { branchId } } }] } : {},
      accessibleBranchIds === null ? {} : { branchId: { in: accessibleBranchIds } },
    ],
  };

  const [
    totalUsers,
    activeUsers,
    inactiveUsers,
    newUsers,
    previousPeriodNewUsers,
  ] = await prisma.$transaction([
    prisma.user.count({
      where: branchWhere,
    }),

    prisma.user.count({
      where: {
        ...branchWhere,
        isActive: true,
      },
    }),

    prisma.user.count({
      where: {
        ...branchWhere,
        isActive: false,
      },
    }),

    prisma.user.count({
      where: {
        ...branchWhere,
        createdAt: {
          gte: from,
          lt: toExclusive,
        },
      },
    }),

    prisma.user.count({
      where: {
        ...branchWhere,
        createdAt: {
          gte: previousFrom,
          lt: previousToExclusive,
        },
      },
    }),
  ]);

  const newUsersChange = calculatePercentageChange(
    newUsers,
    previousPeriodNewUsers,
  );

  return {
    totalUsers,
    activeUsers,
    inactiveUsers,

    newUsers: {
      current: newUsers,
      previous: previousPeriodNewUsers,
      changePercent: newUsersChange,
    },
  };
}
