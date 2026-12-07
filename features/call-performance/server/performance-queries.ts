import "server-only";

import type { Prisma } from "@/prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { TELECALLING_PHASE } from "@/features/lead-work/views";
import { CALL_TASK_TYPES } from "@/features/lead-work/server/call-tasks";

import type { AlertRow, AlertState, CallRow, PerformanceDetail, PerformanceTotals, TeamRow } from "../types";

/**
 * Numbers for Call performance. Every count follows the selected branch (the lead's / task's
 * branch) and the selected dates (office days, IST).
 * - branchIds null = every branch (Admin on "All branches").
 */

export type PerformanceScope = { from: Date; toExclusive: Date; branchIds: string[] | null };

const NOT_REACHED = ["NOT_PICKED", "WRONG_NUMBER"] as const;
const LIST_LIMIT = 200;

function leadBranch(scope: PerformanceScope): Prisma.LeadWhereInput {
  return scope.branchIds ? { branchId: { in: scope.branchIds } } : {};
}

function inRange(scope: PerformanceScope) {
  return { gte: scope.from, lt: scope.toExclusive };
}

/** Prisma 7 types a group's _count loosely (true | object): read _all safely. */
function countAll(value: unknown): number {
  return value && typeof value === "object" && "_all" in value ? Number((value as { _all?: number })._all ?? 0) : 0;
}

const EMPTY: PerformanceTotals = {
  leadsAssigned: 0,
  leadsStillWithThem: 0,
  leadsNotCalled: 0,
  avgFirstCallMinutes: null,
  callsMade: 0,
  callsReached: 0,
  callsNotPicked: 0,
  reusedProofs: 0,
  alertsDue: 0,
  alertsOnTime: 0,
  alertsEscalated: 0,
  snoozes: 0,
  visitsBooked: 0,
  sentToCounsellor: 0,
};

/** Totals for several telecallers at once (a handful of grouped queries, not one per person). */
export async function totalsFor(userIds: string[], scope: PerformanceScope): Promise<Map<string, PerformanceTotals>> {
  const result = new Map(userIds.map((id) => [id, { ...EMPTY }]));
  if (userIds.length === 0) return result;
  const lead = leadBranch(scope);
  const taskBranch: Prisma.TaskWhereInput = scope.branchIds ? { branchId: { in: scope.branchIds } } : {};
  const callTypes = { in: [...CALL_TASK_TYPES] };

  const [assigned, stillWith, calls, reused, alerts, onTime, escalated, snoozes, visits, assignments] = await Promise.all([
    prisma.leadAssignment.groupBy({
      by: ["assignedToId"],
      where: { assignedToId: { in: userIds }, type: "TELECALLING", assignedAt: inRange(scope), lead },
      _count: { _all: true },
    }),
    prisma.leadAssignment.groupBy({
      by: ["assignedToId"],
      where: { assignedToId: { in: userIds }, type: "TELECALLING", endedAt: null, assignedAt: inRange(scope), lead: { ...lead, status: { in: [...TELECALLING_PHASE] } } },
      _count: { _all: true },
    }),
    prisma.leadCallAttempt.groupBy({
      by: ["attemptedById", "outcome"],
      where: { attemptedById: { in: userIds }, attemptedAt: inRange(scope), lead },
      _count: { _all: true },
    }),
    prisma.leadCallAttempt.groupBy({
      by: ["attemptedById"],
      where: { attemptedById: { in: userIds }, attemptedAt: inRange(scope), lead, proofReused: true },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ["assigneeId"],
      where: { assigneeId: { in: userIds }, type: callTypes, dueAt: inRange(scope), status: { not: "CANCELLED" }, ...taskBranch },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ["assigneeId"],
      where: { assigneeId: { in: userIds }, type: callTypes, dueAt: inRange(scope), status: "COMPLETED", escalatedAt: null, ...taskBranch },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ["assigneeId"],
      where: { assigneeId: { in: userIds }, type: callTypes, escalatedAt: inRange(scope), ...taskBranch },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ["assigneeId"],
      where: { assigneeId: { in: userIds }, type: callTypes, dueAt: inRange(scope), ...taskBranch },
      _sum: { snoozeCount: true },
    }),
    prisma.leadVisit.groupBy({
      by: ["createdById"],
      where: { createdById: { in: userIds }, createdAt: inRange(scope), lead },
      _count: { _all: true },
    }),
    // For "speed to lead" and "not called yet": the assignments themselves.
    prisma.leadAssignment.findMany({
      where: { assignedToId: { in: userIds }, type: "TELECALLING", assignedAt: inRange(scope), lead },
      select: { assignedToId: true, leadId: true, assignedAt: true },
      take: 5000,
    }),
  ]);

  const add = (userId: string, field: Exclude<keyof PerformanceTotals, "avgFirstCallMinutes">, value: number) => {
    const totals = result.get(userId);
    if (totals) totals[field] += value;
  };
  for (const row of assigned) add(row.assignedToId, "leadsAssigned", countAll(row._count));
  for (const row of stillWith) add(row.assignedToId, "leadsStillWithThem", countAll(row._count));
  for (const row of reused) add(row.attemptedById, "reusedProofs", countAll(row._count));
  for (const row of alerts) add(row.assigneeId, "alertsDue", countAll(row._count));
  for (const row of onTime) add(row.assigneeId, "alertsOnTime", countAll(row._count));
  for (const row of escalated) add(row.assigneeId, "alertsEscalated", countAll(row._count));
  for (const row of visits) add(row.createdById, "visitsBooked", countAll(row._count));
  for (const row of calls) {
    const totals = result.get(row.attemptedById);
    if (!totals) continue;
    const n = countAll(row._count);
    totals.callsMade += n;
    if (row.outcome === "NOT_PICKED") totals.callsNotPicked += n;
    if (!(NOT_REACHED as readonly string[]).includes(row.outcome)) totals.callsReached += n;
  }
  for (const row of snoozes) {
    const totals = result.get(row.assigneeId);
    if (totals) totals.snoozes += row._sum?.snoozeCount ?? 0;
  }

  // Speed to lead: first call by the same person on that lead after it was assigned to them.
  if (assignments.length > 0) {
    const earliest = new Date(Math.min(...assignments.map((row) => row.assignedAt.getTime())));
    const attempts = await prisma.leadCallAttempt.findMany({
      where: { attemptedById: { in: userIds }, leadId: { in: [...new Set(assignments.map((row) => row.leadId))] }, attemptedAt: { gte: earliest } },
      select: { attemptedById: true, leadId: true, attemptedAt: true },
      orderBy: { attemptedAt: "asc" },
    });
    const byPersonLead = new Map<string, Date[]>();
    for (const attempt of attempts) {
      const key = `${attempt.attemptedById}|${attempt.leadId}`;
      const list = byPersonLead.get(key) ?? [];
      list.push(attempt.attemptedAt);
      byPersonLead.set(key, list);
    }
    const minutes = new Map<string, number[]>();
    for (const assignment of assignments) {
      const first = byPersonLead.get(`${assignment.assignedToId}|${assignment.leadId}`)?.find((at) => at >= assignment.assignedAt);
      const totals = result.get(assignment.assignedToId);
      if (!totals) continue;
      if (!first) {
        totals.leadsNotCalled += 1;
        continue;
      }
      const list = minutes.get(assignment.assignedToId) ?? [];
      list.push((first.getTime() - assignment.assignedAt.getTime()) / 60_000);
      minutes.set(assignment.assignedToId, list);
    }
    for (const [userId, list] of minutes) {
      const totals = result.get(userId);
      if (totals && list.length > 0) totals.avgFirstCallMinutes = Math.round(list.reduce((sum, value) => sum + value, 0) / list.length);
    }
  }

  // Sent to counsellor: their leads that got a counsellor in the dates (one query per person;
  // there are only a few telecallers).
  await Promise.all(
    userIds.map(async (userId) => {
      const sent = await prisma.leadAssignment.count({
        where: { type: "COUNSELLING", assignedAt: inRange(scope), lead: { ...lead, assignments: { some: { type: "TELECALLING", assignedToId: userId } } } },
      });
      const totals = result.get(userId);
      if (totals) totals.sentToCounsellor = sent;
    }),
  );

  return result;
}

/** Every telecaller working in the selected branch(es), with their totals. */
export async function listTeam(scope: PerformanceScope): Promise<TeamRow[]> {
  const people = await prisma.user.findMany({
    where: {
      roles: { has: "TELECALLER" },
      ...(scope.branchIds ? { OR: [{ branchId: { in: scope.branchIds } }, { branchAccesses: { some: { branchId: { in: scope.branchIds } } } }] } : {}),
    },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: { id: true, name: true, username: true, isActive: true, branch: { select: { name: true } } },
  });
  const totals = await totalsFor(
    people.map((person) => person.id),
    scope,
  );
  return people.map((person) => ({
    userId: person.id,
    name: person.name,
    username: person.username,
    branchName: person.branch?.name ?? null,
    isActive: person.isActive,
    totals: totals.get(person.id) ?? { ...EMPTY },
  }));
}

const leadSelect = { id: true, leadCode: true, client: { select: { id: true, givenName: true, middleName: true, surname: true } } } as const;

function leadRef(lead: { id: string; leadCode: string; client: { id: string; givenName: string | null; middleName: string | null; surname: string | null } }) {
  const name = [lead.client.givenName, lead.client.middleName, lead.client.surname].filter(Boolean).join(" ").trim();
  return { id: lead.id, clientId: lead.client.id, leadCode: lead.leadCode, name: name || "Unnamed client" };
}

/** On time = done before escalation; late = done after; missed = escalated and still not done. */
function alertState(task: { status: string; escalatedAt: Date | null }): AlertState {
  if (task.status === "CANCELLED") return "CANCELLED";
  if (task.status === "COMPLETED") return task.escalatedAt ? "LATE" : "ON_TIME";
  if (task.escalatedAt) return "MISSED";
  return "OPEN";
}

/** One telecaller's page: totals, their due call alerts and their calls (latest first). */
export async function getPerformanceDetail(userId: string, scope: PerformanceScope): Promise<PerformanceDetail | null> {
  const person = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, username: true, isActive: true, branch: { select: { name: true } } },
  });
  if (!person) return null;

  const lead = leadBranch(scope);
  const taskBranch: Prisma.TaskWhereInput = scope.branchIds ? { branchId: { in: scope.branchIds } } : {};
  const [totalsMap, tasks, attempts] = await Promise.all([
    totalsFor([userId], scope),
    prisma.task.findMany({
      where: { assigneeId: userId, type: { in: [...CALL_TASK_TYPES] }, dueAt: inRange(scope), leadId: { not: null }, ...taskBranch },
      orderBy: { dueAt: "desc" },
      take: LIST_LIMIT + 1,
      select: {
        id: true,
        type: true,
        visitId: true,
        dueAt: true,
        status: true,
        completedAt: true,
        cancelledAt: true,
        snoozeCount: true,
        escalatedAt: true,
        lead: { select: leadSelect },
        callAttempts: { where: { proofFileId: { not: null } }, orderBy: { attemptedAt: "desc" }, take: 1, select: { id: true, proofReused: true } },
      },
    }),
    prisma.leadCallAttempt.findMany({
      where: { attemptedById: userId, attemptedAt: inRange(scope), lead },
      orderBy: { attemptedAt: "desc" },
      take: LIST_LIMIT + 1,
      select: { id: true, attemptedAt: true, outcome: true, notes: true, taskId: true, proofFileId: true, proofReused: true, lead: { select: leadSelect } },
    }),
  ]);

  const now = Date.now();
  const alerts: AlertRow[] = tasks.slice(0, LIST_LIMIT).flatMap((task) => {
    if (!task.lead || !task.dueAt) return [];
    const closedAt = task.completedAt ?? task.cancelledAt;
    const state = alertState(task);
    const until = task.status === "COMPLETED" ? task.completedAt?.getTime() : task.status === "CANCELLED" ? null : now;
    const late = until ? Math.round((until - task.dueAt.getTime()) / 60_000) : null;
    return [
      {
        id: task.id,
        kind: task.type === "VISIT_CONFIRMATION" ? "CONFIRM_VISIT" : task.visitId ? "MISSED_VISIT" : "CALL_BACK",
        dueAt: task.dueAt.toISOString(),
        closedAt: closedAt?.toISOString() ?? null,
        state,
        lateMinutes: late !== null && late > 0 ? late : late === null ? null : 0,
        snoozeCount: task.snoozeCount,
        escalatedAt: task.escalatedAt?.toISOString() ?? null,
        lead: leadRef(task.lead),
        proof: task.callAttempts[0] ? { callId: task.callAttempts[0].id, reused: task.callAttempts[0].proofReused } : null,
      },
    ];
  });

  const calls: CallRow[] = attempts.slice(0, LIST_LIMIT).map((attempt) => ({
    id: attempt.id,
    at: attempt.attemptedAt.toISOString(),
    outcome: attempt.outcome,
    note: attempt.notes,
    fromAlert: Boolean(attempt.taskId),
    lead: leadRef(attempt.lead),
    proof: attempt.proofFileId ? { callId: attempt.id, reused: attempt.proofReused } : null,
  }));

  return {
    person: { id: person.id, name: person.name, username: person.username, branchName: person.branch?.name ?? null, isActive: person.isActive },
    totals: totalsMap.get(userId) ?? { ...EMPTY },
    alerts,
    calls,
    truncated: tasks.length > LIST_LIMIT || attempts.length > LIST_LIMIT,
  };
}
