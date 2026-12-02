import "server-only";

import type { Prisma } from "@/prisma/generated/prisma/client";
import { LeadAssignmentType, ROLES } from "@/prisma/generated/prisma/enums";

// India has no daylight saving, so the office day boundary is a fixed +05:30.
const IST_OFFSET = "+05:30";

/** Start of today and of this week (Monday) in India time, as UTC instants. */
function officePeriodStarts(now = new Date()) {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const dayStart = new Date(`${ymd}T00:00:00${IST_OFFSET}`);
  // getUTCDay on the IST date string gives the IST weekday (0 = Sunday).
  const weekday = new Date(`${ymd}T00:00:00Z`).getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;
  const weekStart = new Date(dayStart.getTime() - daysSinceMonday * 24 * 60 * 60 * 1000);

  return { dayStart, weekStart };
}

/**
 * Picks the telecaller with the fewest TELECALLING assignments today (IST) for a new lead.
 * Tie-break: fewer this week -> assigned longest ago -> id (stable).
 * Counts all of the person's assignments (every branch they cover), so load is fair overall.
 *
 * Must run inside the intake transaction: the per-branch advisory lock makes two leads arriving
 * at the same moment wait for each other, so they cannot both pick the same person.
 * Returns null when nobody is eligible (the lead then stays NEW for reception to assign).
 */
export async function pickLeastLoadedTelecaller(
  tx: Prisma.TransactionClient,
  branchId: string,
): Promise<string | null> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`lead-assign:${branchId}`}, 0))`;

  // Eligible: active telecaller account, ACTIVE employee, primary or extra access to the branch.
  // Admins are excluded: they can be assigned manually but never receive automatic leads.
  const candidates = await tx.user.findMany({
    where: {
      isActive: true,
      roles: { has: ROLES.TELECALLER },
      NOT: { roles: { has: ROLES.ADMIN } },
      employee: { employmentStatus: "ACTIVE" },
      OR: [{ branchId }, { branchAccesses: { some: { branchId } } }],
    },
    select: { id: true },
  });

  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0].id;

  const ids = candidates.map((candidate) => candidate.id);
  const { dayStart, weekStart } = officePeriodStarts();

  const [today, week, latest] = await Promise.all([
    tx.leadAssignment.groupBy({
      by: ["assignedToId"],
      where: { assignedToId: { in: ids }, type: LeadAssignmentType.TELECALLING, assignedAt: { gte: dayStart } },
      _count: { _all: true },
    }),
    tx.leadAssignment.groupBy({
      by: ["assignedToId"],
      where: { assignedToId: { in: ids }, type: LeadAssignmentType.TELECALLING, assignedAt: { gte: weekStart } },
      _count: { _all: true },
    }),
    tx.leadAssignment.groupBy({
      by: ["assignedToId"],
      where: { assignedToId: { in: ids }, type: LeadAssignmentType.TELECALLING },
      _max: { assignedAt: true },
    }),
  ]);

  const todayCount = new Map(today.map((row) => [row.assignedToId, row._count._all]));
  const weekCount = new Map(week.map((row) => [row.assignedToId, row._count._all]));
  // Never assigned = 0, so new telecallers come first on a tie.
  const lastAssigned = new Map(latest.map((row) => [row.assignedToId, row._max.assignedAt?.getTime() ?? 0]));

  ids.sort(
    (a, b) =>
      (todayCount.get(a) ?? 0) - (todayCount.get(b) ?? 0) ||
      (weekCount.get(a) ?? 0) - (weekCount.get(b) ?? 0) ||
      (lastAssigned.get(a) ?? 0) - (lastAssigned.get(b) ?? 0) ||
      a.localeCompare(b),
  );

  return ids[0];
}
