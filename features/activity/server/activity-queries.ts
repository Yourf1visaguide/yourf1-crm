import "server-only";

import type { Prisma } from "@/prisma/generated/prisma/client";
import { ApiError } from "@/lib/api-error";
import { isNotificationEventType, NOTIFICATION_EVENTS } from "@/lib/notifications/catalogue";
import { prisma } from "@/lib/prisma";

import { actionsInGroup, actionsWithSeverity, personHandle, type ActivityLabels } from "../describe";
import type { ActivityItem, ActivityQuery, ActivityResponse, ActivitySummary, ActivitySummaryQuery } from "../schemas";

/** Branch from the header selector: null = all branches (admin). Resolved by the route. */
export type ActivityScope = { branchId: string | null };

const DAY_MS = 24 * 60 * 60 * 1000;

function officeDayStart(value: string) {
  return new Date(`${value}T00:00:00.000+05:30`);
}

function officeDayEndExclusive(value: string) {
  return new Date(officeDayStart(value).getTime() + DAY_MS);
}

function parseCursor(cursor?: string) {
  if (!cursor) return null;
  const separator = cursor.indexOf("_");
  const at = new Date(cursor.slice(0, separator));
  const id = cursor.slice(separator + 1);
  if (separator < 1 || Number.isNaN(at.getTime()) || !id) throw new ApiError("BAD_REQUEST", "Invalid cursor.", 400);
  return { at, id };
}

/** Filters shared by the list and the summary (dates, branch, person, type). */
function baseConditions(query: ActivitySummaryQuery, scope: ActivityScope, range?: { gte: Date; lt: Date }) {
  const conditions: Prisma.AuditLogWhereInput[] = [
    { createdAt: range ?? { gte: officeDayStart(query.from), lt: officeDayEndExclusive(query.to) } },
  ];
  // Every audit row stores its branch in metadata.branchId (lib/audit/audit.ts).
  if (scope.branchId) conditions.push({ metadata: { path: ["branchId"], equals: scope.branchId } });
  if (query.actorId) conditions.push({ actorId: query.actorId });
  if (query.group) conditions.push({ action: { in: actionsInGroup(query.group) } });
  return conditions;
}

const actorSelect = { select: { id: true, name: true, email: true, username: true, roles: true } } as const;

/** Newest first, in pages ("Load more"). Admin-only (AUDIT_LOG_READ), checked by the route. */
export async function listActivity(query: ActivityQuery, scope: ActivityScope): Promise<ActivityResponse> {
  const cursor = parseCursor(query.cursor);
  const conditions = baseConditions(query, scope);
  if (query.severity) conditions.push({ action: { in: actionsWithSeverity(query.severity) } });
  if (cursor) {
    conditions.push({ OR: [{ createdAt: { lt: cursor.at } }, { createdAt: cursor.at, id: { lt: cursor.id } }] });
  }

  const rows = await prisma.auditLog.findMany({
    where: { AND: conditions },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
    select: { id: true, action: true, entityType: true, entityId: true, metadata: true, createdAt: true, actor: actorSelect },
  });

  const page = rows.slice(0, query.limit);
  const [targets, labels] = await Promise.all([resolveTargets(page), resolveLabels(page.map((row) => row.metadata))]);
  const last = page.at(-1);

  return {
    items: page.map<ActivityItem>((row) => {
      const branchId = metaValue(row.metadata, "branchId");
      return {
        id: row.id,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        metadata: row.metadata,
        createdAt: row.createdAt.toISOString(),
        actor: row.actor,
        target: targets.get(`${row.entityType}:${row.entityId}`) ?? fallbackTarget(row.metadata),
        branchName: branchId ? (labels[branchId] ?? null) : null,
      };
    }),
    nextCursor: rows.length > query.limit && last ? `${last.createdAt.toISOString()}_${last.id}` : null,
    labels,
  };
}

/** Numbers for the cards: events (and the same span before, for the trend), people, sensitive, failed. */
export async function getActivitySummary(query: ActivitySummaryQuery, scope: ActivityScope): Promise<ActivitySummary> {
  const start = officeDayStart(query.from);
  const end = officeDayEndExclusive(query.to);
  const previous = { gte: new Date(start.getTime() - (end.getTime() - start.getTime())), lt: start };
  const where = (...extra: Prisma.AuditLogWhereInput[]) => ({ AND: [...baseConditions(query, scope), ...extra] });

  const [events, previousEvents, people, sensitive, failed] = await Promise.all([
    prisma.auditLog.count({ where: where() }),
    prisma.auditLog.count({ where: { AND: baseConditions(query, scope, previous) } }),
    prisma.auditLog.groupBy({ by: ["actorId"], where: where({ actorId: { not: null } }), orderBy: { actorId: "asc" } }),
    prisma.auditLog.count({ where: where({ action: { in: actionsWithSeverity("sensitive") } }) }),
    prisma.auditLog.count({ where: where({ action: { in: actionsWithSeverity("failed") } }) }),
  ]);
  return { events, previousEvents, people: people.length, sensitive, failed };
}

function metaValue(metadata: unknown, key: string): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === "string" && value ? value : null;
}

function fallbackTarget(metadata: unknown): string | null {
  return metaValue(metadata, "leadCode") ?? metaValue(metadata, "name") ?? metaValue(metadata, "displayName");
}

/** Names for the records on this page, fetched in one query per kind (not per row). */
async function resolveTargets(rows: { entityType: string; entityId: string }[]) {
  const idsOf = (type: string) => [...new Set(rows.filter((row) => row.entityType === type).map((row) => row.entityId))];
  const map = new Map<string, string>();

  const [users, leads, branches, clients, applications] = await Promise.all([
    idsOf("User").length ? prisma.user.findMany({ where: { id: { in: idsOf("User") } }, select: { id: true, email: true, username: true } }) : [],
    idsOf("Lead").length ? prisma.lead.findMany({ where: { id: { in: idsOf("Lead") } }, select: { id: true, leadCode: true } }) : [],
    idsOf("Branch").length ? prisma.branch.findMany({ where: { id: { in: idsOf("Branch") } }, select: { id: true, name: true } }) : [],
    idsOf("Client").length
      ? prisma.client.findMany({ where: { id: { in: idsOf("Client") } }, select: { id: true, givenName: true, surname: true } })
      : [],
    idsOf("Application").length
      ? prisma.application.findMany({ where: { id: { in: idsOf("Application") } }, select: { id: true, originatingLead: { select: { leadCode: true } }, applicationCode: true } })
      : [],
  ]);

  // People by username (names repeat, usernames do not).
  users.forEach((user) => map.set(`User:${user.id}`, personHandle(user)));
  leads.forEach((lead) => map.set(`Lead:${lead.id}`, lead.leadCode));
  branches.forEach((branch) => map.set(`Branch:${branch.id}`, branch.name));
  clients.forEach((client) => map.set(`Client:${client.id}`, [client.givenName, client.surname].filter(Boolean).join(" ") || "a client"));
  applications.forEach((app) => map.set(`Application:${app.id}`, app.originatingLead?.leadCode ?? app.applicationCode));
  for (const id of idsOf("NotificationRule")) {
    if (isNotificationEventType(id)) map.set(`NotificationRule:${id}`, NOTIFICATION_EVENTS[id].label);
  }
  return map;
}

// Ids are cuid / better-auth ids: letters and digits, 20+ characters.
const ID_LIKE = /^[A-Za-z0-9]{20,40}$/;

/** Every id-looking value in the metadata (assignees, branches...) mapped to a readable name. */
async function resolveLabels(metadataList: unknown[]): Promise<ActivityLabels> {
  const ids = new Set<string>();
  const collect = (value: unknown, depth: number) => {
    if (depth > 3 || value === null || value === undefined) return;
    if (typeof value === "string") {
      if (ID_LIKE.test(value)) ids.add(value);
    } else if (Array.isArray(value)) {
      value.forEach((item) => collect(item, depth + 1));
    } else if (typeof value === "object") {
      Object.values(value).forEach((item) => collect(item, depth + 1));
    }
  };
  metadataList.forEach((metadata) => collect(metadata, 0));
  if (ids.size === 0) return {};

  const list = [...ids];
  const [users, branches] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: list } }, select: { id: true, email: true, username: true } }),
    prisma.branch.findMany({ where: { id: { in: list } }, select: { id: true, name: true } }),
  ]);
  const labels: ActivityLabels = {};
  users.forEach((user) => (labels[user.id] = personHandle(user)));
  branches.forEach((branch) => (labels[branch.id] = branch.name));
  return labels;
}

/** People who appear in the log (for the person filter). */
export async function listActivityActors() {
  const groups = await prisma.auditLog.groupBy({ by: ["actorId"], where: { actorId: { not: null } }, orderBy: { actorId: "asc" } });
  const ids = groups.map((group) => group.actorId).filter((id): id is string => Boolean(id));
  if (ids.length === 0) return [];
  return prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true, username: true }, orderBy: { email: "asc" } });
}
