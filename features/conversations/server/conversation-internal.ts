import "server-only";

import { writeAudit } from "@/lib/audit/audit";
import { notificationTransaction, notify } from "@/lib/notifications/notify";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/prisma/generated/prisma/client";

import { DEPARTMENT_ROLE, INBOX_TAG_LABEL, ROUTE_DEPARTMENT_LABEL, departmentsOf, isRouteDepartment, type InboxTag, type RouteDepartment } from "../routing";
import type { ConversationNoteItem } from "../types";
import type { ConversationAccess } from "./conversation-access";
import { publishInboxChange } from "./inbox-realtime";

/**
 * Staff-only side of a conversation (15 Dec). Nothing here is ever sent to WhatsApp, and none of
 * it counts as a reply to the student.
 *  - Internal notes: anyone who can open the chat (Filing / Teaching / Finance only see chats
 *    routed to them, and can only write notes).
 *  - Routing (Reception + Admin): send the chat to Filing, Teaching or Finance with a question.
 *    The department's staff of the chat's branch are notified and get an Action center item until
 *    one of them answers with a note; then the person who routed it is told to reply.
 *  - Tags: internal labels from a fixed list (people who can reply).
 */

type Tx = Prisma.TransactionClient;
type Access = ConversationAccess & { conversation: { id: string; branchId: string; clientId: string } };

const NOTES_LIMIT = 300;

async function loadForUpdate(tx: Tx, conversationId: string) {
  await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`;
  const row = await tx.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: {
      id: true,
      branchId: true,
      clientId: true,
      contactName: true,
      contactPhone: true,
      tags: true,
      assignedDepartment: true,
      routedById: true,
      routeAnsweredAt: true,
      branch: { select: { name: true } },
      client: { select: { givenName: true, surname: true } },
    },
  });
  const student = [row.client.givenName, row.client.surname].filter(Boolean).join(" ").trim() || row.contactName || row.contactPhone || "A student";
  return { ...row, student };
}

const inboxLink = (conversationId: string) => `/inbox?c=${conversationId}`;

// ------------------------------------------------------------------------------------- notes

export async function listNotes(conversationId: string): Promise<ConversationNoteItem[]> {
  const rows = await prisma.conversationNote.findMany({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
    take: NOTES_LIMIT,
    select: { id: true, body: true, routedTo: true, createdAt: true, author: { select: { id: true, name: true } } },
  });
  return rows.reverse().map((row) => ({
    id: row.id,
    body: row.body,
    routedTo: isRouteDepartment(row.routedTo) ? row.routedTo : null,
    createdAt: row.createdAt.toISOString(),
    author: row.author,
  }));
}

/** Adds an internal note. A note from the department the chat is routed to answers the routing. */
export async function addNote(access: Access, body: string) {
  const { actor } = access;
  const result = await notificationTransaction(async (tx) => {
    const conversation = await loadForUpdate(tx, access.conversation.id);
    const note = await tx.conversationNote.create({ data: { conversationId: conversation.id, authorId: actor.id, body }, select: { id: true } });

    const routed = isRouteDepartment(conversation.assignedDepartment) ? conversation.assignedDepartment : null;
    const answers = Boolean(routed && !conversation.routeAnsweredAt && departmentsOf(actor.roles).includes(routed));
    if (answers && routed) {
      await tx.conversation.update({ where: { id: conversation.id }, data: { routeAnsweredAt: new Date() } });
      if (conversation.routedById) {
        await notify(tx, {
          event: "INBOX_ROUTE_ANSWERED",
          title: `${ROUTE_DEPARTMENT_LABEL[routed]} answered about ${conversation.student}`,
          message: `${actor.name} added an internal note. Reply to the student.`,
          branchId: conversation.branchId,
          assigneeIds: [conversation.routedById],
          assigneesOnly: true,
          actorId: actor.id,
          context: { studentName: conversation.student, branchName: conversation.branch.name },
          link: inboxLink(conversation.id),
          entity: { type: "Conversation", id: conversation.id },
        });
      }
    }

    await writeAudit(tx, {
      actorId: actor.id,
      action: "CONVERSATION_NOTE_ADDED",
      entityType: "Client",
      entityId: conversation.clientId,
      branchId: conversation.branchId,
      // Never the note text in the audit: it may hold private details.
      metadata: { conversationId: conversation.id, noteId: note.id, ...(answers && routed ? { answeredFor: routed } : {}) },
    });
    return { id: note.id, answeredRoute: answers };
  });
  await publishInboxChange({ conversationId: access.conversation.id });
  return result;
}

// ----------------------------------------------------------------------------------- routing

/** Department staff of the chat's branch (primary branch or extra access), active accounts. */
async function departmentStaff(tx: Tx, department: RouteDepartment, branchId: string) {
  const users = await tx.user.findMany({
    where: {
      isActive: true,
      roles: { has: DEPARTMENT_ROLE[department] },
      OR: [{ branchId }, { branchAccesses: { some: { branchId } } }],
    },
    select: { id: true },
  });
  return users.map((user) => user.id);
}

export async function routeConversation(access: Access, department: RouteDepartment, question: string) {
  const { actor } = access;
  await notificationTransaction(async (tx) => {
    const conversation = await loadForUpdate(tx, access.conversation.id);
    const label = ROUTE_DEPARTMENT_LABEL[department];
    const now = new Date();

    await tx.conversation.update({
      where: { id: conversation.id },
      data: { assignedDepartment: department, assignedAt: now, routedById: actor.id, routeAnsweredAt: null },
    });
    // The question is an internal note (shown in the chat, marked "Routed to …").
    await tx.conversationNote.create({ data: { conversationId: conversation.id, authorId: actor.id, body: question, routedTo: department } });

    const staff = await departmentStaff(tx, department, conversation.branchId);
    await notify(tx, {
      event: "INBOX_ROUTED",
      title: `${label}: question about ${conversation.student}`,
      message: question.length > 200 ? `${question.slice(0, 200)}…` : question,
      branchId: conversation.branchId,
      assigneeIds: staff,
      assigneesOnly: true,
      actorId: actor.id,
      context: { studentName: conversation.student, branchName: conversation.branch.name, detail: `Routed by ${actor.name}` },
      link: inboxLink(conversation.id),
      entity: { type: "Conversation", id: conversation.id },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      action: "CONVERSATION_ROUTED",
      entityType: "Client",
      entityId: conversation.clientId,
      branchId: conversation.branchId,
      metadata: { conversationId: conversation.id, department, from: conversation.assignedDepartment, notified: staff.length },
    });
  });
  await publishInboxChange({ conversationId: access.conversation.id });
}

/** Done with the department: it no longer sees the chat. */
export async function clearRouting(access: Access) {
  const { actor } = access;
  const changed = await prisma.$transaction(async (tx) => {
    const conversation = await loadForUpdate(tx, access.conversation.id);
    if (!conversation.assignedDepartment) return false;
    await tx.conversation.update({
      where: { id: conversation.id },
      data: { assignedDepartment: null, assignedAt: null, routedById: null, routeAnsweredAt: null },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "CONVERSATION_ROUTE_CLEARED",
      entityType: "Client",
      entityId: conversation.clientId,
      branchId: conversation.branchId,
      metadata: { conversationId: conversation.id, department: conversation.assignedDepartment, answered: conversation.routeAnsweredAt !== null },
    });
    return true;
  });
  if (changed) await publishInboxChange({ conversationId: access.conversation.id });
}

// -------------------------------------------------------------------------------------- tags

export async function setTags(access: Access, tags: InboxTag[]) {
  const { actor } = access;
  const next = [...new Set(tags)].sort();
  const changed = await prisma.$transaction(async (tx) => {
    const conversation = await loadForUpdate(tx, access.conversation.id);
    const before = [...conversation.tags].sort();
    if (JSON.stringify(before) === JSON.stringify(next)) return false;
    await tx.conversation.update({ where: { id: conversation.id }, data: { tags: next } });
    const label = (list: string[]) => list.map((tag) => INBOX_TAG_LABEL[tag as InboxTag] ?? tag).join(", ") || "none";
    await writeAudit(tx, {
      actorId: actor.id,
      action: "CONVERSATION_TAGS_CHANGED",
      entityType: "Client",
      entityId: conversation.clientId,
      branchId: conversation.branchId,
      metadata: { conversationId: conversation.id, from: label(before), to: label(next) },
    });
    return true;
  });
  if (changed) await publishInboxChange({ conversationId: access.conversation.id });
  return next;
}
