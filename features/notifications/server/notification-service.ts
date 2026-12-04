import "server-only";

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/prisma/generated/prisma/client";
import { getCurrentUser } from "@/lib/auth/get-current-user-server-side";
import { ApiError } from "@/lib/api-error";
import type { NotificationSection } from "@/lib/notifications/catalogue";

import type { NotificationAction, NotificationListQuery } from "../schemas";
import type { NotificationItem, NotificationListResponse, NotificationSummary } from "../types";

/** Any signed-in user (notifications are personal; every query is limited to their own rows). */
export async function requireNotificationUser() {
  const user = await getCurrentUser();
  if (!user) throw new ApiError("UNAUTHENTICATED", "Authentication is required.", 401);
  if (user.branchLocked) throw new ApiError("BRANCH_INACTIVE", "Your branch has been deactivated.", 403);
  return user;
}

const itemSelect = {
  id: true,
  type: true,
  category: true,
  section: true,
  priority: true,
  title: true,
  message: true,
  context: true,
  link: true,
  dueAt: true,
  readAt: true,
  archivedAt: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

function toItem(row: Prisma.NotificationGetPayload<{ select: typeof itemSelect }>): NotificationItem {
  return {
    ...row,
    section: (row.section as NotificationSection | null) ?? null,
    context: (row.context as NotificationItem["context"]) ?? null,
    dueAt: row.dueAt?.toISOString() ?? null,
    readAt: row.readAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

const URGENT_PRIORITIES = ["HIGH", "URGENT"] as const;

export async function listNotifications(userId: string, query: NotificationListQuery): Promise<NotificationListResponse> {
  const mine: Prisma.NotificationWhereInput = { userId };
  const stateWhere: Prisma.NotificationWhereInput =
    query.state === "archived"
      ? { archivedAt: { not: null } }
      : query.state === "unread"
        ? { archivedAt: null, readAt: null }
        : query.state === "read"
          ? { archivedAt: null, readAt: { not: null } }
          : { archivedAt: null };

  const where: Prisma.NotificationWhereInput = {
    AND: [
      mine,
      stateWhere,
      query.category ? { category: query.category } : {},
      query.priorityOnly === "true" ? { readAt: null, priority: { in: [...URGENT_PRIORITIES] } } : {},
      query.search
        ? { OR: [{ title: { contains: query.search, mode: "insensitive" } }, { message: { contains: query.search, mode: "insensitive" } }] }
        : {},
    ],
  };

  const [rows, unread, total, priority, read, archived, perCategory] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      take: query.limit + 1,
      select: itemSelect,
    }),
    prisma.notification.count({ where: { userId, archivedAt: null, readAt: null } }),
    prisma.notification.count({ where: { userId, archivedAt: null } }),
    prisma.notification.count({ where: { userId, archivedAt: null, readAt: null, priority: { in: [...URGENT_PRIORITIES] } } }),
    prisma.notification.count({ where: { userId, archivedAt: null, readAt: { not: null } } }),
    prisma.notification.count({ where: { userId, archivedAt: { not: null } } }),
    prisma.notification.groupBy({
      by: ["category"],
      where: { userId, archivedAt: null },
      _count: { _all: true },
      orderBy: { category: "asc" },
    }),
  ]);

  const byCategory: NotificationListResponse["byCategory"] = {};
  for (const group of perCategory) {
    const count = group._count;
    if (count && typeof count === "object" && "_all" in count) byCategory[group.category] = count._all ?? 0;
  }

  const page = rows.slice(0, query.limit);
  return {
    items: page.map(toItem),
    nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    counts: { unread, total, priority, read, archived },
    byCategory,
  };
}

/**
 * Bell + sidebar badges. Section badges follow the header branch selector
 * (selected branch + notifications without a branch); "all"/none = every branch.
 */
export async function getNotificationSummary(userId: string, selectedBranchId: string | null): Promise<NotificationSummary> {
  const branchWhere: Prisma.NotificationWhereInput =
    selectedBranchId && selectedBranchId !== "all" ? { OR: [{ branchId: selectedBranchId }, { branchId: null }] } : {};

  const [unread, latest, perSection] = await prisma.$transaction([
    prisma.notification.count({ where: { userId, archivedAt: null, readAt: null } }),
    prisma.notification.findFirst({
      where: { userId, archivedAt: null, readAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    }),
    prisma.notification.groupBy({
      by: ["section"],
      where: { userId, archivedAt: null, readAt: null, section: { not: null }, ...branchWhere },
      _count: { _all: true },
      orderBy: { section: "asc" },
    }),
  ]);

  const sections: NotificationSummary["sections"] = {};
  for (const group of perSection) {
    const count = group._count;
    if (group.section && count && typeof count === "object" && "_all" in count) {
      sections[group.section as NotificationSection] = count._all ?? 0;
    }
  }

  return { unread, latestUnreadId: latest?.id ?? null, sections };
}

/** Bulk / single actions on the user's OWN notifications only. Returns how many changed. */
export async function applyNotificationAction(userId: string, body: NotificationAction): Promise<number> {
  const now = new Date();
  const target: Prisma.NotificationWhereInput = body.all
    ? { userId, ...(body.action === "unarchive" ? { archivedAt: { not: null } } : { archivedAt: null }) }
    : { userId, id: { in: body.ids ?? [] } };

  switch (body.action) {
    case "read":
      return (await prisma.notification.updateMany({ where: { ...target, readAt: null }, data: { readAt: now } })).count;
    case "unread":
      return (await prisma.notification.updateMany({ where: target, data: { readAt: null } })).count;
    case "archive":
      return (await prisma.notification.updateMany({ where: target, data: { archivedAt: now } })).count;
    case "unarchive":
      return (await prisma.notification.updateMany({ where: target, data: { archivedAt: null } })).count;
    // "Clear": read + moved to Archived.
    case "clear":
      return (await prisma.notification.updateMany({ where: target, data: { archivedAt: now, readAt: now } })).count;
    // No "delete": people archive instead, so nobody can say a notification never came. Archived
    // ones are removed by the job after 90 days.
  }
}

/** Job tick: read ones auto-archive after 30 days; archived deleted after 90 days. */
export async function tidyNotifications(): Promise<{ archived: number; deleted: number }> {
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const archived = await prisma.notification.updateMany({
    where: { archivedAt: null, readAt: { lt: new Date(now - 30 * day) } },
    data: { archivedAt: new Date() },
  });
  const deleted = await prisma.notification.deleteMany({ where: { archivedAt: { lt: new Date(now - 90 * day) } } });
  return { archived: archived.count, deleted: deleted.count };
}
