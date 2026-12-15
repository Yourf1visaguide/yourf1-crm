import "server-only";

import type { Prisma } from "@/prisma/generated/prisma/client";
import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { notify, notificationTransaction } from "@/lib/notifications/notify";
import { prisma } from "@/lib/prisma";

import { isAdminRole } from "../rules";
import { mentionedUsernames, type CreateNoteInput } from "../schemas";
import { assertProfileWritable, requireProfileAccess, usersWhoCanOpen } from "./profile-access";

/**
 * Notes & follow-ups on a client profile (the team's conversation point).
 * - "@username" mentions notify that person; a follow-up is a task with an assignee and due date.
 * - Admin sees every note; everyone else only notes they wrote, were mentioned in or were assigned.
 * - Notes are never deleted, only hidden. The audit never contains the note text.
 */

const PAGE = 30;

const noteSelect = {
  id: true,
  body: true,
  leadId: true,
  createdAt: true,
  editedAt: true,
  author: { select: { id: true, name: true, username: true, email: true } },
  lead: { select: { leadCode: true } },
  mentions: { select: { user: { select: { id: true, name: true, username: true, email: true } } } },
  followUp: {
    select: {
      id: true,
      status: true,
      dueAt: true,
      completedAt: true,
      assignee: { select: { id: true, name: true, username: true, email: true } },
    },
  },
} satisfies Prisma.ClientNoteSelect;

export type ProfileNote = {
  id: string;
  body: string;
  leadId: string | null;
  leadCode: string | null;
  createdAt: string;
  author: { id: string; name: string; username: string | null; email: string };
  mentions: { id: string; name: string; username: string | null; email: string }[];
  followUp: {
    id: string;
    status: string;
    dueAt: string | null;
    completedAt: string | null;
    assignee: { id: string; name: string; username: string | null; email: string };
  } | null;
  canHide: boolean;
  canComplete: boolean;
};

function visibleTo(userId: string, admin: boolean): Prisma.ClientNoteWhereInput {
  if (admin) return {};
  return { OR: [{ authorId: userId }, { mentions: { some: { userId } } }, { followUp: { assigneeId: userId } }] };
}

function toNote(row: Prisma.ClientNoteGetPayload<{ select: typeof noteSelect }>, viewerId: string, admin: boolean): ProfileNote {
  return {
    id: row.id,
    body: row.body,
    leadId: row.leadId,
    leadCode: row.lead?.leadCode ?? null,
    createdAt: row.createdAt.toISOString(),
    author: row.author,
    mentions: row.mentions.map((mention) => mention.user),
    followUp: row.followUp
      ? {
          id: row.followUp.id,
          status: row.followUp.status,
          dueAt: row.followUp.dueAt?.toISOString() ?? null,
          completedAt: row.followUp.completedAt?.toISOString() ?? null,
          assignee: row.followUp.assignee,
        }
      : null,
    canHide: admin || row.author.id === viewerId,
    canComplete: Boolean(row.followUp) && (admin || row.author.id === viewerId || row.followUp?.assignee.id === viewerId),
  };
}

/** Newest first, in pages. `focus` (from a notification link) is always included when visible. */
export async function listNotes(clientId: string, options: { cursor?: string | null; focus?: string | null }) {
  const { actor } = await requireProfileAccess(clientId);
  const admin = isAdminRole(actor.roles);
  const where: Prisma.ClientNoteWhereInput = { clientId, deletedAt: null, ...visibleTo(actor.id, admin) };

  const rows = await prisma.clientNote.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE + 1,
    ...(options.cursor ? { cursor: { id: options.cursor }, skip: 1 } : {}),
    select: noteSelect,
  });
  const page = rows.slice(0, PAGE);
  let focused = null;
  if (options.focus && !page.some((row) => row.id === options.focus)) {
    focused = await prisma.clientNote.findFirst({ where: { ...where, id: options.focus }, select: noteSelect });
  }
  return {
    items: [...page, ...(focused ? [focused] : [])].map((row) => toNote(row, actor.id, admin)),
    nextCursor: rows.length > PAGE ? (page.at(-1)?.id ?? null) : null,
  };
}

/** People to suggest after "@": active staff who can open this profile. */
export async function mentionablePeople(clientId: string, query: string) {
  const { actor } = await requireProfileAccess(clientId, "CLIENT_NOTE_CREATE");
  const search = query.trim().toLowerCase().replace(/^@/, "");
  const candidates = await prisma.user.findMany({
    where: {
      isActive: true,
      username: search ? { startsWith: search } : { not: null },
      id: { not: actor.id },
    },
    select: { id: true, name: true, username: true, email: true, roles: true },
    orderBy: { username: "asc" },
    take: 40,
  });
  const allowed = await usersWhoCanOpen(prisma, clientId, candidates.map((user) => user.id));
  // Typing "@as": a short list; empty search (follow-up picker): everyone allowed, up to 25.
  return candidates.filter((user) => allowed.has(user.id)).slice(0, search ? 8 : 25);
}

function excerpt(body: string) {
  const line = body.replace(/\s+/g, " ").trim();
  return line.length > 120 ? `${line.slice(0, 117)}…` : line;
}

export async function createNote(clientId: string, input: CreateNoteInput) {
  const { actor, client, visibleLeads } = await requireProfileAccess(clientId, "CLIENT_NOTE_CREATE");
  assertProfileWritable(client);

  const newest = visibleLeads.at(-1);
  const leadId = input.leadId ?? newest?.id ?? null;
  const lead = visibleLeads.find((row) => row.id === leadId);
  if (!lead) throw new ApiError("NOT_FOUND", "Lead not found.", 404);

  // Mentions: real, active people who can open this profile (otherwise the link would not work).
  const usernames = mentionedUsernames(input.body);
  const mentioned = usernames.length
    ? await prisma.user.findMany({ where: { username: { in: usernames }, isActive: true }, select: { id: true, username: true } })
    : [];
  const unknown = usernames.filter((name) => !mentioned.some((user) => user.username === name));
  if (unknown.length) throw new ApiError("VALIDATION_ERROR", `No active colleague is called @${unknown[0]}.`, 400);

  const followUpAssignee = input.followUp?.assigneeId ?? null;
  const checkIds = [...new Set([...mentioned.map((user) => user.id), ...(followUpAssignee ? [followUpAssignee] : [])])];
  const canOpen = await usersWhoCanOpen(prisma, clientId, checkIds);
  const blocked = mentioned.find((user) => !canOpen.has(user.id));
  if (blocked) throw new ApiError("VALIDATION_ERROR", `@${blocked.username} cannot open this client's profile, so they would not see the note.`, 400);
  if (followUpAssignee && !canOpen.has(followUpAssignee)) {
    throw new ApiError("VALIDATION_ERROR", "The person for the follow-up cannot open this client's profile.", 400);
  }
  const dueAt = input.followUp ? new Date(input.followUp.dueAt) : null;
  if (dueAt && dueAt.getTime() < Date.now() - 5 * 60_000) throw new ApiError("VALIDATION_ERROR", "The follow-up date is in the past.", 400);
  if (input.followUp && !client.branchId) throw new ApiError("BAD_REQUEST", "This client has no branch yet.", 400);

  const studentName = await prisma.client
    .findUnique({ where: { id: clientId }, select: { givenName: true, surname: true } })
    .then((row) => [row?.givenName, row?.surname].filter(Boolean).join(" ") || "a client");
  const authorHandle = actor.email.split("@")[0];
  const link = (noteId: string) => `/clients/${clientId}?note=${noteId}`;
  const context = { studentName, leadCode: lead.leadCode, branchName: client.branch?.name ?? null };

  return notificationTransaction(async (tx) => {
    const task = input.followUp
      ? await tx.task.create({
          data: {
            type: "LEAD_FOLLOW_UP",
            title: excerpt(input.body).slice(0, 120),
            description: input.body,
            assigneeId: input.followUp.assigneeId,
            createdById: actor.id,
            dueAt,
            entityType: "Lead",
            entityId: lead.id,
            branchId: client.branchId as string,
          },
          select: { id: true },
        })
      : null;

    const note = await tx.clientNote.create({
      data: { clientId, leadId: lead.id, authorId: actor.id, body: input.body, followUpTaskId: task?.id ?? null },
      select: { id: true },
    });
    if (mentioned.length) {
      await tx.clientNoteMention.createMany({ data: mentioned.map((user) => ({ noteId: note.id, userId: user.id })), skipDuplicates: true });
    }

    await writeAudit(tx, {
      actorId: actor.id,
      action: "CLIENT_NOTE_ADDED",
      entityType: "Client",
      entityId: clientId,
      branchId: client.branchId,
      metadata: { noteId: note.id, leadId: lead.id, leadCode: lead.leadCode, mentions: mentioned.length, ...(task ? { followUpAssigneeId: followUpAssignee, dueAt: dueAt?.toISOString() } : {}) },
    });

    const others = mentioned.map((user) => user.id).filter((id) => id !== actor.id && id !== followUpAssignee);
    if (others.length) {
      await notify(tx, {
        event: "NOTE_MENTION",
        title: `${authorHandle} mentioned you`,
        message: excerpt(input.body),
        branchId: client.branchId,
        assigneeIds: others,
        assigneesOnly: true,
        actorId: actor.id,
        context,
        link: link(note.id),
        entity: { type: "Client", id: clientId },
      });
    }
    if (task && followUpAssignee && followUpAssignee !== actor.id) {
      await notify(tx, {
        event: "TASK_ASSIGNED",
        title: `Follow-up from ${authorHandle}`,
        message: excerpt(input.body),
        branchId: client.branchId,
        assigneeIds: [followUpAssignee],
        assigneesOnly: true,
        actorId: actor.id,
        context,
        link: link(note.id),
        entity: { type: "Task", id: task.id },
        dueAt,
      });
    }
    return { id: note.id };
  });
}

export async function updateNote(clientId: string, noteId: string, type: "complete_follow_up" | "reopen_follow_up" | "hide") {
  const { actor, client } = await requireProfileAccess(clientId);
  assertProfileWritable(client);
  const admin = isAdminRole(actor.roles);

  return notificationTransaction(async (tx) => {
    const note = await tx.clientNote.findFirst({
      where: { id: noteId, clientId, deletedAt: null, ...visibleTo(actor.id, admin) },
      select: { id: true, authorId: true, leadId: true, body: true, followUp: { select: { id: true, status: true, assigneeId: true } } },
    });
    if (!note) throw new ApiError("NOT_FOUND", "Note not found.", 404);

    if (type === "hide") {
      if (!admin && note.authorId !== actor.id) throw new ApiError("FORBIDDEN", "Only the writer (or an admin) can remove a note.", 403);
      await tx.clientNote.update({ where: { id: note.id }, data: { deletedAt: new Date() } });
      if (note.followUp && (note.followUp.status === "OPEN" || note.followUp.status === "IN_PROGRESS")) {
        await tx.task.update({ where: { id: note.followUp.id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
      }
      await writeAudit(tx, { actorId: actor.id, action: "CLIENT_NOTE_HIDDEN", entityType: "Client", entityId: clientId, branchId: client.branchId, metadata: { noteId: note.id } });
      return { id: note.id };
    }

    const followUp = note.followUp;
    if (!followUp) throw new ApiError("BAD_REQUEST", "This note has no follow-up.", 400);
    if (!admin && note.authorId !== actor.id && followUp.assigneeId !== actor.id) {
      throw new ApiError("FORBIDDEN", "Only the person it is assigned to, the writer or an admin can change this follow-up.", 403);
    }
    const done = type === "complete_follow_up";
    if (done === (followUp.status === "COMPLETED")) return { id: note.id };
    await tx.task.update({ where: { id: followUp.id }, data: done ? { status: "COMPLETED", completedAt: new Date() } : { status: "OPEN", completedAt: null } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: done ? "FOLLOW_UP_COMPLETED" : "FOLLOW_UP_REOPENED",
      entityType: "Client",
      entityId: clientId,
      branchId: client.branchId,
      metadata: { noteId: note.id, taskId: followUp.id, leadId: note.leadId },
    });
    if (done && note.authorId !== actor.id) {
      await notify(tx, {
        event: "FOLLOW_UP_COMPLETED",
        title: `${actor.email.split("@")[0]} finished your follow-up`,
        message: excerpt(note.body),
        branchId: client.branchId,
        assigneeIds: [note.authorId],
        assigneesOnly: true,
        actorId: actor.id,
        link: `/clients/${clientId}?note=${note.id}`,
        entity: { type: "Task", id: followUp.id },
      });
    }
    return { id: note.id };
  });
}
