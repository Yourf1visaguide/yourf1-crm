import "server-only";

import { isAdmin } from "@/lib/auth/admin-guard";
import { hasPermission } from "@/lib/auth/branch-access";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/prisma/generated/prisma/client";
import type { ROLES } from "@/prisma/generated/prisma/enums";
import { loadTeachingTasks, teachingTaskVisibility, teachingTaskWhere } from "@/features/teaching/server/tasks";
import { loadTeacherActions } from "@/features/teaching/server/teacher-actions";
import { leadProfileLink } from "@/features/client-profile/links";
import { CALL_TASK_TYPES } from "@/features/lead-work/server/call-tasks";
import { loadCounsellingCheckIns, seesCounsellingCheckIns } from "@/features/lead-work/server/counselling-check-ins";
import { countInboxActions, loadInboxActions, seesInboxActions } from "@/features/conversations/server/inbox-actions";
import { DOCUMENT_ALERT_STOP_STATUSES, OUTSTANDING_DOCUMENT_STATUSES } from "@/features/documents/document-config";

import type { ActionCenterData, ActionTab, CallAction, DocumentAction, FollowUpAction, IssueAction } from "../types";

/**
 * Action center (owner's rule, 7 Dec): each person sees their own required actions; Admin sees all.
 *  - Calls: call backs / visit confirmations due now. Telecaller: own. Reception: escalated ones
 *    of the branch (someone must step in). Admin: all.
 *  - Documents (converted clients only): Reception collects missing "alert" documents; Filing also
 *    verifies uploaded ones; Admin both.
 *  - Follow-ups (from profile notes): own open ones. Admin: everyone's.
 *  - Office issues: open ones (Reception + Admin).
 *  - Counselling check-ins: leads the counsellor has not moved for 48 h (own; Admin: all).
 *  - Inbox: chats routed to my department to answer (Filing / Teaching / Finance; Admin: all) and
 *    students past the reply time (Admin).
 * Everything follows the header branch selector (branchIds null = all branches this person may see).
 */

type Actor = { id: string; roles: ROLES[]; branchId: string | null };
type Scope = { branchIds: string[] | null };

const LIMIT = 200;
const OPEN = ["OPEN", "IN_PROGRESS"] as const;

function nameOf(client: { givenName: string | null; middleName?: string | null; surname: string | null } | null | undefined) {
  return [client?.givenName, client?.middleName, client?.surname].map((part) => part?.trim()).filter(Boolean).join(" ") || "Unnamed client";
}

function branchWhere(scope: Scope) {
  return scope.branchIds ? { branchId: { in: scope.branchIds } } : {};
}

/** Which kinds of actions this person has. */
export function actionRoles(actor: Pick<Actor, "roles">) {
  const admin = isAdmin(actor.roles);
  const has = (permission: Parameters<typeof hasPermission>[1]) => hasPermission(actor.roles, permission);
  return {
    admin,
    ownCalls: has("TELECALLING_READ"),
    escalatedCalls: !admin && has("LEAD_READ_ALL"), // Reception
    documents: has("DOCUMENT_READ"),
    verifyDocuments: has("DOCUMENT_VERIFY"),
    issues: has("OFFICE_REPORT_READ"),
  };
}

// ---------------------------------------------------------------------------------------- calls

function callWhere(actor: Actor, scope: Scope, now: Date): Prisma.TaskWhereInput | null {
  const roles = actionRoles(actor);
  const base: Prisma.TaskWhereInput = { type: { in: [...CALL_TASK_TYPES] }, status: { in: [...OPEN] }, dueAt: { lte: now }, leadId: { not: null }, ...branchWhere(scope) };
  if (roles.admin) return base;
  const who: Prisma.TaskWhereInput[] = [];
  if (roles.ownCalls) who.push({ assigneeId: actor.id });
  if (roles.escalatedCalls) who.push({ escalatedAt: { not: null } });
  return who.length ? { ...base, OR: who } : null;
}

async function loadCalls(actor: Actor, scope: Scope, now: Date): Promise<CallAction[]> {
  const where = callWhere(actor, scope, now);
  if (!where) return [];
  const rows = await prisma.task.findMany({
    where,
    orderBy: { dueAt: "asc" },
    take: LIMIT,
    select: {
      id: true,
      type: true,
      title: true,
      dueAt: true,
      visitId: true,
      escalatedAt: true,
      assignee: { select: { id: true, name: true } },
      lead: { select: { id: true, leadCode: true, client: { select: { id: true, givenName: true, middleName: true, surname: true } } } },
    },
  });
  return rows.flatMap((row) =>
    row.lead && row.dueAt
      ? [
          {
            id: row.id,
            kind: row.type === "VISIT_CONFIRMATION" ? "visit_confirmation" : row.visitId ? "missed_visit" : "callback",
            title: row.title,
            dueAt: row.dueAt.toISOString(),
            escalated: row.escalatedAt !== null,
            clientName: nameOf(row.lead.client),
            leadCode: row.lead.leadCode,
            assignee: row.assignee.id === actor.id ? null : row.assignee.name,
            link: leadProfileLink(row.lead.client.id, row.lead.id),
          } satisfies CallAction,
        ]
      : [],
  );
}

// ------------------------------------------------------------------------------------ documents

function documentStatuses(actor: Actor): ("PENDING" | "MISSING" | "RECEIVED")[] {
  const roles = actionRoles(actor);
  if (!roles.documents) return [];
  return roles.verifyDocuments ? [...OUTSTANDING_DOCUMENT_STATUSES, "RECEIVED"] : [...OUTSTANDING_DOCUMENT_STATUSES];
}

function documentWhere(actor: Actor, scope: Scope): Prisma.ApplicationDocumentWhereInput | null {
  const statuses = documentStatuses(actor);
  if (statuses.length === 0) return null;
  return {
    application: { status: { notIn: [...DOCUMENT_ALERT_STOP_STATUSES] }, originatingLead: { status: "CONVERTED" }, ...branchWhere(scope) },
    OR: [
      // Missing "alert" documents (the ones that are chased).
      { status: { in: [...OUTSTANDING_DOCUMENT_STATUSES] }, requirement: { alertWhenMissing: true } },
      // Uploaded and waiting for Filing.
      ...(statuses.includes("RECEIVED") ? [{ status: "RECEIVED" as const }] : []),
    ],
  };
}

async function loadDocuments(actor: Actor, scope: Scope): Promise<DocumentAction[]> {
  const where = documentWhere(actor, scope);
  if (!where) return [];
  const rows = await prisma.applicationDocument.findMany({
    where,
    orderBy: [{ applicationId: "asc" }, { createdAt: "asc" }],
    take: 1000,
    select: {
      name: true,
      status: true,
      nextReminderAt: true,
      application: {
        select: {
          id: true,
          clientId: true,
          branch: { select: { name: true } },
          client: { select: { givenName: true, middleName: true, surname: true } },
          originatingLead: { select: { id: true, leadCode: true } },
        },
      },
    },
  });

  const groups = new Map<string, DocumentAction>();
  for (const row of rows) {
    const application = row.application;
    if (!application.originatingLead) continue;
    const group =
      groups.get(application.id) ??
      ({
        applicationId: application.id,
        clientName: nameOf(application.client),
        leadCode: application.originatingLead.leadCode,
        branchName: application.branch.name,
        toCheck: [],
        missing: [],
        nextReminderAt: null,
        link: leadProfileLink(application.clientId, application.originatingLead.id, { tab: "documents" }),
      } satisfies DocumentAction);
    if (row.status === "RECEIVED") group.toCheck.push(row.name);
    else {
      group.missing.push(row.name);
      const next = row.nextReminderAt?.toISOString() ?? null;
      if (next && (!group.nextReminderAt || next < group.nextReminderAt)) group.nextReminderAt = next;
    }
    groups.set(application.id, group);
  }
  // Files waiting to be checked first, then the most missing.
  return [...groups.values()].sort((a, b) => b.toCheck.length - a.toCheck.length || b.missing.length - a.missing.length).slice(0, LIMIT);
}

// ----------------------------------------------------------------------------------- follow-ups

function followUpWhere(actor: Actor, scope: Scope): Prisma.TaskWhereInput {
  return {
    type: "LEAD_FOLLOW_UP",
    status: { in: [...OPEN] },
    note: { is: { deletedAt: null } },
    ...(isAdmin(actor.roles) ? {} : { assigneeId: actor.id }),
    ...branchWhere(scope),
  };
}

async function loadFollowUps(actor: Actor, scope: Scope): Promise<FollowUpAction[]> {
  const rows = await prisma.task.findMany({
    where: followUpWhere(actor, scope),
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    take: LIMIT,
    select: {
      id: true,
      title: true,
      description: true,
      dueAt: true,
      assignee: { select: { id: true, name: true } },
      note: { select: { id: true, body: true, clientId: true, leadId: true, client: { select: { givenName: true, middleName: true, surname: true } } } },
    },
  });
  const admin = isAdmin(actor.roles);
  return rows.flatMap((row) => {
    const note = row.note;
    if (!note) return [];
    const text = (row.description || note.body || row.title).replace(/\s+/g, " ").trim();
    return [
      {
        taskId: row.id,
        noteId: note.id,
        clientId: note.clientId,
        clientName: nameOf(note.client),
        text: text.length > 200 ? `${text.slice(0, 200)}…` : text,
        dueAt: row.dueAt?.toISOString() ?? null,
        assignee: row.assignee.id === actor.id ? null : row.assignee.name,
        canComplete: admin || row.assignee.id === actor.id,
        link: `/clients/${note.clientId}?${new URLSearchParams({ ...(note.leadId ? { lead: note.leadId } : {}), tab: "notes", note: note.id }).toString()}`,
      },
    ];
  });
}

// --------------------------------------------------------------------------------------- issues

async function loadIssues(actor: Actor, scope: Scope): Promise<IssueAction[]> {
  if (!actionRoles(actor).issues) return [];
  const rows = await prisma.officeIssue.findMany({
    where: { status: "OPEN", ...branchWhere(scope) },
    orderBy: { createdAt: "asc" },
    take: LIMIT,
    select: { id: true, label: true, category: true, note: true, followUpRequired: true, createdAt: true, branch: { select: { name: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    category: row.category,
    note: row.note,
    followUpRequired: row.followUpRequired,
    branchName: row.branch.name,
    openedAt: row.createdAt.toISOString(),
    link: "/office-reports",
  }));
}

// ----------------------------------------------------------------------------------------- api

/** Teaching tab: Reception (parent calls, exam fees), teachers (urgent prep) and Admin. Each sees only their own tasks. */
function seesTeaching(actor: Actor) {
  return hasPermission(actor.roles, "TEACHING_CONTACT_PARENT") || hasPermission(actor.roles, "TEACHING_RECORD");
}

/** Teaching tab: the tasks plus the teacher's live actions (attendance due today, exam not booked). */
async function loadTeaching(actor: Actor, scope: Scope) {
  if (!seesTeaching(actor)) return [];
  const [tasks, live] = await Promise.all([
    loadTeachingTasks(actor, scope.branchIds),
    hasPermission(actor.roles, "TEACHING_RECORD") ? loadTeacherActions(actor, scope.branchIds) : [],
  ]);
  return [...live, ...tasks];
}

function visibleTabs(actor: Actor): ActionTab[] {
  const roles = actionRoles(actor);
  const tabs: ActionTab[] = [];
  if (roles.admin || roles.ownCalls || roles.escalatedCalls) tabs.push("calls");
  if (seesCounsellingCheckIns(actor)) tabs.push("counselling");
  if (seesInboxActions(actor)) tabs.push("inbox");
  if (roles.documents) tabs.push("documents");
  tabs.push("followUps"); // anyone can be given a follow-up
  if (roles.issues) tabs.push("issues");
  if (seesTeaching(actor)) tabs.push("teaching");
  return tabs;
}

export async function loadActionCenter(actor: Actor, scope: Scope, now = new Date()): Promise<ActionCenterData> {
  const [calls, counselling, inbox, documents, followUps, issues, teaching] = await Promise.all([
    loadCalls(actor, scope, now),
    loadCounsellingCheckIns(actor, scope.branchIds, now),
    loadInboxActions(actor, scope.branchIds),
    loadDocuments(actor, scope),
    loadFollowUps(actor, scope),
    loadIssues(actor, scope),
    loadTeaching(actor, scope),
  ]);
  const counts: Record<ActionTab, number> = { calls: calls.length, counselling: counselling.length, inbox: inbox.length, documents: documents.length, followUps: followUps.length, issues: issues.length, teaching: teaching.length };
  const roles = actionRoles(actor);
  return {
    tabs: visibleTabs(actor).map((key) => ({ key, count: counts[key] })),
    seesTeam: roles.admin || roles.escalatedCalls || roles.verifyDocuments,
    calls,
    counselling,
    inbox,
    documents,
    followUps,
    issues,
    teaching,
  };
}

/** Sidebar number: open required actions (counts only, cheap). */
export async function countActions(actor: Actor, scope: Scope, now = new Date()): Promise<number> {
  const callFilter = callWhere(actor, scope, now);
  const documentFilter = documentWhere(actor, scope);
  const [calls, counselling, inbox, documentGroups, followUps, issues, teaching, teacherLive] = await Promise.all([
    callFilter ? prisma.task.count({ where: callFilter }) : 0,
    loadCounsellingCheckIns(actor, scope.branchIds, now).then((rows) => rows.length),
    countInboxActions(actor, scope.branchIds),
    documentFilter ? prisma.applicationDocument.findMany({ where: documentFilter, distinct: ["applicationId"], select: { applicationId: true }, take: 1000 }).then((rows) => rows.length) : 0,
    prisma.task.count({ where: followUpWhere(actor, scope) }),
    actionRoles(actor).issues ? prisma.officeIssue.count({ where: { status: "OPEN", ...branchWhere(scope) } }) : 0,
    seesTeaching(actor) ? prisma.task.count({ where: { ...teachingTaskWhere(scope.branchIds), ...teachingTaskVisibility(actor) } }) : 0,
    hasPermission(actor.roles, "TEACHING_RECORD") ? loadTeacherActions(actor, scope.branchIds).then((rows) => rows.length) : 0,
  ]);
  return calls + counselling + inbox + documentGroups + followUps + issues + teaching + teacherLive;
}
