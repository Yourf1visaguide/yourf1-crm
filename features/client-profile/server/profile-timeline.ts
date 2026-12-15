import "server-only";

import { prisma } from "@/lib/prisma";
import { personHandle } from "@/features/activity/describe";

import { can, isAdminRole } from "../rules";
import { requireProfileAccess } from "./profile-access";

/**
 * The client's story, newest first: what happened on each lead (status, calls, visits, assignments,
 * registration, application) plus profile edits and the notes this person may see. Append-only:
 * corrections show as new entries, nothing is rewritten.
 */
export type TimelineKind = "lead" | "status" | "call" | "visit" | "assignment" | "registration" | "application" | "profile" | "note";

export type TimelineEvent = {
  id: string;
  at: string;
  kind: TimelineKind;
  leadCode: string | null;
  actor: string | null; // username
  title: string;
  detail: string | null;
};

type Person = { username: string | null; email: string } | null;
const who = (user: Person) => (user ? personHandle(user) : null);
const words = (value: string | null | undefined) => (value ? value.replaceAll("_", " ").toLowerCase() : "");
const STATUS_WORDS: Record<string, string> = { TELECALLERASSIGNED: "telecaller assigned", COUNSELORASSIGNED: "counsellor assigned" };
const status = (value: string | null | undefined) => (value ? (STATUS_WORDS[value] ?? words(value)) : "");

const LIMIT = 300;

export async function getTimeline(clientId: string, leadId: string | null): Promise<TimelineEvent[]> {
  const { actor, visibleLeads } = await requireProfileAccess(clientId);
  const leads = leadId ? visibleLeads.filter((lead) => lead.id === leadId) : visibleLeads;
  const ids = leads.map((lead) => lead.id);
  const codeOf = new Map(visibleLeads.map((lead) => [lead.id, lead.leadCode]));
  const applicationIds = leads.map((lead) => lead.originatedApplication?.id).filter((id): id is string => Boolean(id));
  const admin = isAdminRole(actor.roles);
  const person = { select: { username: true, email: true } } as const;
  const identityVisible = can(actor.roles, "CLIENT_IDENTITY_READ");

  const [history, calls, visitEvents, assignments, registrations, appAudit, profileAudit, notes] = await Promise.all([
    prisma.leadStatusHistory.findMany({ where: { leadId: { in: ids } }, select: { id: true, leadId: true, fromStatus: true, toStatus: true, reason: true, changedAt: true, source: true, changedBy: person } }),
    prisma.leadCallAttempt.findMany({ where: { leadId: { in: ids } }, select: { id: true, leadId: true, outcome: true, notes: true, attemptedAt: true, attemptedBy: person } }),
    prisma.leadVisitEvent.findMany({
      where: { visit: { leadId: { in: ids } } },
      select: { id: true, eventType: true, newPromisedAt: true, newStatus: true, note: true, createdAt: true, changedBy: person, visit: { select: { leadId: true } } },
    }),
    prisma.leadAssignment.findMany({
      where: { leadId: { in: ids } },
      select: { id: true, leadId: true, type: true, assignedAt: true, endedAt: true, source: true, assignedTo: person, assignedBy: person },
    }),
    prisma.registration.findMany({ where: { leadId: { in: ids } }, select: { id: true, leadId: true, registrationCode: true, registeredAt: true, registeredBy: person } }),
    applicationIds.length
      ? prisma.auditLog.findMany({
          where: { entityType: "Application", entityId: { in: applicationIds }, action: "APPLICATION_STATUS_CHANGED" },
          select: { id: true, metadata: true, createdAt: true, actor: person },
        })
      : [],
    prisma.auditLog.findMany({
      where: { entityType: "Client", entityId: clientId, action: { in: identityVisible ? ["CLIENT_PROFILE_UPDATED", "CLIENT_IDENTITY_UPDATED"] : ["CLIENT_PROFILE_UPDATED"] } },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, action: true, metadata: true, createdAt: true, actor: person },
    }),
    prisma.clientNote.findMany({
      where: {
        clientId,
        deletedAt: null,
        ...(leadId ? { leadId } : {}),
        ...(admin ? {} : { OR: [{ authorId: actor.id }, { mentions: { some: { userId: actor.id } } }, { followUp: { assigneeId: actor.id } }] }),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, leadId: true, body: true, createdAt: true, author: person, followUp: { select: { status: true, assignee: person } } },
    }),
  ]);

  const events: TimelineEvent[] = [];
  const add = (event: Omit<TimelineEvent, "at"> & { at: Date }) => events.push({ ...event, at: event.at.toISOString() });

  for (const lead of leads) {
    const previous = lead.previousLeadId ? codeOf.get(lead.previousLeadId) : null;
    add({ id: `lead-${lead.id}`, at: lead.createdAt, kind: "lead", leadCode: lead.leadCode, actor: null, title: previous ? "New lead started (client returned)" : "Lead created", detail: `${previous ? `After ${previous} · ` : ""}source: ${words(lead.source)}` });
  }
  for (const row of history) {
    if (!row.fromStatus) continue; // the first status is shown as "Lead created"
    // Same status = a counselling check-in ("Continue"), not a move.
    const title = row.fromStatus === row.toStatus ? `Check-in: still ${status(row.toStatus)}` : `Status: ${status(row.fromStatus)} → ${status(row.toStatus)}`;
    add({ id: `status-${row.id}`, at: row.changedAt, kind: "status", leadCode: codeOf.get(row.leadId) ?? null, actor: who(row.changedBy), title, detail: row.reason });
  }
  for (const row of calls) {
    add({ id: `call-${row.id}`, at: row.attemptedAt, kind: "call", leadCode: codeOf.get(row.leadId) ?? null, actor: who(row.attemptedBy), title: `Call: ${words(row.outcome)}`, detail: row.notes });
  }
  for (const row of visitEvents) {
    const when = row.newPromisedAt ? row.newPromisedAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null;
    add({ id: `visit-${row.id}`, at: row.createdAt, kind: "visit", leadCode: codeOf.get(row.visit.leadId) ?? null, actor: who(row.changedBy), title: `Visit ${words(row.eventType)}${row.newStatus ? `: ${words(row.newStatus)}` : ""}`, detail: [when, row.note].filter(Boolean).join(" · ") || null });
  }
  for (const row of assignments) {
    const role = row.type === "TELECALLING" ? "Telecaller" : "Counsellor";
    add({ id: `assign-${row.id}`, at: row.assignedAt, kind: "assignment", leadCode: codeOf.get(row.leadId) ?? null, actor: row.source === "SYSTEM" ? null : who(row.assignedBy), title: `${role}: ${who(row.assignedTo)}`, detail: row.source === "SYSTEM" ? "Assigned automatically" : null });
    if (row.endedAt) add({ id: `unassign-${row.id}`, at: row.endedAt, kind: "assignment", leadCode: codeOf.get(row.leadId) ?? null, actor: null, title: `${role} ${who(row.assignedTo)} handed over`, detail: null });
  }
  for (const row of registrations) {
    add({ id: `reg-${row.id}`, at: row.registeredAt, kind: "registration", leadCode: codeOf.get(row.leadId) ?? null, actor: who(row.registeredBy), title: "Converted: registration created", detail: row.registrationCode });
  }
  for (const row of appAudit) {
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    add({ id: `app-${row.id}`, at: row.createdAt, kind: "application", leadCode: typeof meta.leadCode === "string" ? meta.leadCode : null, actor: who(row.actor), title: `Application: ${status(meta.fromStatus as string)} → ${status(meta.toStatus as string)}`, detail: typeof meta.note === "string" ? meta.note : null });
  }
  for (const row of profileAudit) {
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    const fields = meta.changes && typeof meta.changes === "object" ? Object.keys(meta.changes).length : 0;
    add({ id: `profile-${row.id}`, at: row.createdAt, kind: "profile", leadCode: null, actor: who(row.actor), title: `Updated ${typeof meta.sectionLabel === "string" ? meta.sectionLabel : "the profile"}`, detail: fields ? `${fields} change${fields === 1 ? "" : "s"}` : null });
  }
  for (const row of notes) {
    const line = row.body.replace(/\s+/g, " ").trim();
    add({ id: `note-${row.id}`, at: row.createdAt, kind: "note", leadCode: row.leadId ? (codeOf.get(row.leadId) ?? null) : null, actor: who(row.author), title: row.followUp ? `Follow-up for ${who(row.followUp.assignee)}` : "Note", detail: line.length > 160 ? `${line.slice(0, 157)}…` : line });
  }

  return events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, LIMIT);
}
