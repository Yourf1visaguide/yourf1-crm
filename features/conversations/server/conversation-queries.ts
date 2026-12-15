import "server-only";

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/prisma/generated/prisma/client";
import { getFreeFormWindowEnd, resolveSendEndpoint } from "@/features/messaging/send-whatsapp-message";

import { INBOX_TAG_LABEL, isRouteDepartment, type InboxTag } from "../routing";
import type { ConversationListQuery } from "../schemas/conversation-schemas";
import type { ConversationDetail, ConversationListResponse, ConversationRoute, MessageItem, MessagePage } from "../types";

// ---------------------------------------------------------------------------
// Shared selects / helpers
// ---------------------------------------------------------------------------

const activeAssignment = {
  where: { endedAt: null },
  orderBy: { assignedAt: "desc" },
  take: 1,
  select: { assignedTo: { select: { id: true, name: true } } },
} satisfies Prisma.Lead$assignmentsArgs;

const leadSelect = { id: true, leadCode: true, status: true, assignments: activeAssignment } satisfies Prisma.LeadSelect;

const conversationSummarySelect = {
  id: true,
  status: true,
  contactName: true,
  contactPhone: true,
  contactUsername: true,
  lastMessagePreview: true,
  lastMessageAt: true,
  lastInboundAt: true,
  lastOutboundAt: true,
  tags: true,
  assignedDepartment: true,
  assignedAt: true,
  routeAnsweredAt: true,
  slaDueAt: true,
  slaBreachedAt: true,
  routedBy: { select: { name: true } },
  assignedTo: { select: { id: true, name: true } },
  lead: { select: leadSelect },
  client: {
    select: {
      givenName: true,
      middleName: true,
      surname: true,
      // Latest lead, when the conversation itself is not linked to one.
      leads: { orderBy: { createdAt: "desc" }, take: 1, select: leadSelect },
    },
  },
} satisfies Prisma.ConversationSelect;

type ConversationSummaryRow = Prisma.ConversationGetPayload<{ select: typeof conversationSummarySelect }>;

function handleOf(row: { contactPhone: string | null; contactUsername: string | null }): string {
  if (row.contactPhone) return row.contactPhone;
  if (row.contactUsername) return `@${row.contactUsername}`;
  return "WhatsApp user";
}

function summarize(row: ConversationSummaryRow) {
  const clientName = [row.client.givenName, row.client.middleName, row.client.surname].filter(Boolean).join(" ").trim();
  const lead = row.lead ?? row.client.leads[0] ?? null;
  return {
    displayName: clientName || row.contactName || handleOf(row),
    handle: handleOf(row),
    lead: lead ? { id: lead.id, leadCode: lead.leadCode, status: lead.status } : null,
    assignedTo: row.assignedTo ?? lead?.assignments[0]?.assignedTo ?? null,
    needsReply: Boolean(row.lastInboundAt && (!row.lastOutboundAt || row.lastInboundAt > row.lastOutboundAt)),
    tags: row.tags.filter((tag): tag is InboxTag => tag in INBOX_TAG_LABEL),
    route: routeOf(row),
    replyOverdue: row.slaBreachedAt !== null,
  };
}

function routeOf(row: Pick<ConversationSummaryRow, "assignedDepartment" | "assignedAt" | "routeAnsweredAt" | "routedBy">): ConversationRoute | null {
  if (!isRouteDepartment(row.assignedDepartment)) return null;
  return {
    department: row.assignedDepartment,
    routedBy: row.routedBy?.name ?? null,
    routedAt: row.assignedAt?.toISOString() ?? null,
    answeredAt: row.routeAnsweredAt?.toISOString() ?? null,
  };
}

// The customer wrote last and nobody answered yet (open conversations only).
const needsReplyWhere: Prisma.ConversationWhereInput = {
  status: { not: "CLOSED" },
  OR: [
    { lastInboundAt: { not: null }, lastOutboundAt: null },
    { lastInboundAt: { gt: prisma.conversation.fields.lastOutboundAt } },
  ],
};

/** Inbox sidebar badge: conversations in the user's scope waiting for a reply. */
export async function countConversationsNeedingReply(scope: Prisma.ConversationWhereInput): Promise<number> {
  return prisma.conversation.count({ where: { AND: [scope, needsReplyWhere] } });
}

/** Department inbox badge: chats routed to them and not answered yet. */
export async function countRoutedWaiting(scope: Prisma.ConversationWhereInput, departments: string[]): Promise<number> {
  return prisma.conversation.count({ where: { AND: [scope, { assignedDepartment: { in: departments as never[] }, routeAnsweredAt: null }] } });
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

export async function listConversations(query: ConversationListQuery, scope: Prisma.ConversationWhereInput): Promise<ConversationListResponse> {
  const and: Prisma.ConversationWhereInput[] = [scope];

  if (query.filter === "open") and.push({ status: { not: "CLOSED" } });
  if (query.filter === "closed") and.push({ status: "CLOSED" });
  if (query.filter === "needs_reply") and.push(needsReplyWhere);
  if (query.filter === "routed") and.push({ assignedDepartment: { not: null } });

  if (query.search) {
    const contains = { contains: query.search, mode: "insensitive" as const };
    and.push({
      OR: [
        { contactName: contains },
        { contactPhone: { contains: query.search.replace(/[^\d+]/g, "") || query.search } },
        { contactUsername: contains },
        { client: { givenName: contains } },
        { client: { surname: contains } },
      ],
    });
  }

  // One extra row tells us whether there is a next page.
  const rows = await prisma.conversation.findMany({
    where: { AND: and },
    orderBy: [{ lastMessageAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
    skip: (query.page - 1) * query.limit,
    take: query.limit + 1,
    select: conversationSummarySelect,
  });

  return {
    conversations: rows.slice(0, query.limit).map((row) => ({
      id: row.id,
      status: row.status,
      lastMessagePreview: row.lastMessagePreview,
      lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
      ...summarize(row),
    })),
    hasMore: rows.length > query.limit,
  };
}

// ---------------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------------

export async function getConversationDetail(
  conversationId: string,
  access: { canReply: boolean; canRoute: boolean },
): Promise<ConversationDetail> {
  const { canReply } = access;
  const row = await prisma.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: {
      ...conversationSummarySelect,
      branchId: true,
      lastInboundEndpointId: true,
      branch: { select: { name: true, isActive: true } },
      client: { select: { ...conversationSummarySelect.client.select, whatsappPhone: true, normalizedPhone: true, whatsappUserId: true } },
    },
  });

  const summary = summarize(row);
  const endpoint = await resolveSendEndpoint(row.branchId, row.lastInboundEndpointId);
  const windowEnd = endpoint ? await getFreeFormWindowEnd(row.id, endpoint.id) : null;
  const hasRecipient = Boolean(row.client.whatsappPhone || row.client.normalizedPhone || row.contactPhone || row.client.whatsappUserId);

  const sendBlockedReason = !canReply
    ? "You can view this conversation but not reply."
    : !row.branch.isActive
      ? "This branch is inactive (read-only)."
      : !endpoint
        ? "This branch has no active WhatsApp number. Add one in Settings → Integrations."
        : !hasRecipient
          ? "This contact has no WhatsApp number or WhatsApp user id."
          : null;

  return {
    id: row.id,
    status: row.status,
    branchName: row.branch.name,
    phone: row.contactPhone,
    username: row.contactUsername,
    windowExpiresAt: windowEnd?.toISOString() ?? null,
    canSend: sendBlockedReason === null,
    sendBlockedReason,
    displayName: summary.displayName,
    handle: summary.handle,
    lead: summary.lead,
    assignedTo: summary.assignedTo,
    tags: summary.tags,
    route: summary.route,
    replyDueAt: row.slaDueAt?.toISOString() ?? null,
    replyOverdue: summary.replyOverdue,
    // Every reader can write internal notes (on an active branch).
    canNote: row.branch.isActive,
    canTag: canReply && row.branch.isActive,
    canRoute: access.canRoute && row.branch.isActive,
  };
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

type Details = {
  answers?: Record<string, unknown>;
  latitude?: number | null;
  longitude?: number | null;
  replyTo?: string; // inbound: wamid of the quoted message
  replyToMessageId?: string; // outbound: our message id
  fileName?: string | null;
  sentBy?: string;
};

function asDetails(value: Prisma.JsonValue): Details {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Details) : {};
}

export async function getMessagePage(conversationId: string, before: string | undefined, limit: number): Promise<MessagePage> {
  // Newest first from the cursor, then reversed for display.
  const rows = await prisma.conversationMessage.findMany({
    where: { conversationId },
    orderBy: [{ messageAt: "desc" }, { id: "desc" }],
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
    take: limit + 1,
    select: {
      id: true,
      direction: true,
      channel: true,
      type: true,
      status: true,
      body: true,
      details: true,
      messageAt: true,
      templateName: true,
      failureReason: true,
      providerMediaId: true,
      storageKey: true,
      mimeType: true,
      fileName: true,
      externalMessageId: true,
      sentBy: { select: { name: true } },
    },
  });

  const page = rows.slice(0, limit);
  // Cursor for "load older": the oldest message on this page (last in newest-first order).
  const nextCursor = rows.length > limit ? (page.at(-1)?.id ?? null) : null;

  // Quoted messages (reply-to), resolved in one query.
  const wamids = page.map((row) => asDetails(row.details).replyTo).filter((value): value is string => Boolean(value));
  const ids = page.map((row) => asDetails(row.details).replyToMessageId).filter((value): value is string => Boolean(value));
  const quoted =
    wamids.length || ids.length
      ? await prisma.conversationMessage.findMany({
          where: { conversationId, OR: [{ externalMessageId: { in: wamids } }, { id: { in: ids } }] },
          select: { id: true, externalMessageId: true, body: true, type: true },
        })
      : [];

  const messages: MessageItem[] = [...page].reverse().map((row) => {
    const details = asDetails(row.details);
    const target = quoted.find((item) => (details.replyTo && item.externalMessageId === details.replyTo) || item.id === details.replyToMessageId);
    const answers = details.answers && row.type === "FORM_SUBMISSION" ? details.answers : null;

    return {
      id: row.id,
      direction: row.direction,
      channel: row.channel,
      type: row.type,
      status: row.status,
      body: row.body,
      messageAt: row.messageAt.toISOString(),
      templateName: row.templateName,
      failureReason: row.failureReason,
      sentByName: row.sentBy?.name ?? (details.sentBy?.startsWith("system:") ? "Automatic" : null),
      hasMedia: Boolean(row.storageKey || row.providerMediaId),
      mimeType: row.mimeType,
      fileName: row.fileName ?? details.fileName ?? null,
      formAnswers: answers ? Object.fromEntries(Object.entries(answers).map(([key, value]) => [key, String(value ?? "")])) : null,
      location:
        typeof details.latitude === "number" && typeof details.longitude === "number" ? { latitude: details.latitude, longitude: details.longitude } : null,
      replyTo: target ? { id: target.id, preview: (target.body ?? `[${target.type.toLowerCase()}]`).slice(0, 120) } : null,
    };
  });

  return { messages, nextCursor };
}
