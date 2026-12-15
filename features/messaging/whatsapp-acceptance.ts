import "server-only";

import { publishInboxChange } from "@/features/conversations/server/inbox-realtime";
import { stopReplyClock } from "@/features/conversations/server/inbox-sla";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/audit";
import { contentFileIds, whatsappContentSchema } from "./whatsapp-message-content";

/** The HTTP response and the signed receipt may race. Only one transaction records acceptance. */
export async function confirmWhatsAppAcceptance(id: string, attempt: string, endpointId: string, wamid: string, at: Date) {
  const conversationId = await prisma.$transaction(async (tx) => {
    const claimed = await tx.conversationMessage.updateMany({
      where: { id, endpointId, channel: "WHATSAPP", direction: "OUTBOUND", status: "PENDING",
        externalMessageId: null, details: { path: ["attempt"], equals: attempt } },
      data: { externalMessageId: wamid, status: "SENT", sentAt: at },
    });
    if (!claimed.count) return;
    const row = await tx.conversationMessage.findUniqueOrThrow({
      where: { id }, select: { body: true, details: true, sentById: true, conversationId: true, conversation: { select: { branchId: true, clientId: true } } },
    });
    const details = row.details as { content: unknown; sentBy: string };
    const content = whatsappContentSchema.parse(details.content);
    await tx.conversation.updateMany({
      where: { id: row.conversationId, OR: [{ lastOutboundAt: null }, { lastOutboundAt: { lte: at } }] },
      data: { lastOutboundAt: at },
    });
    await tx.conversation.updateMany({
      where: { id: row.conversationId, OR: [{ lastMessageAt: null }, { lastMessageAt: { lte: at } }] },
      data: { lastMessageAt: at, lastMessagePreview: row.body?.slice(0, 120) ?? null },
    });
    if (row.sentById) {
      await tx.conversation.updateMany({ where: { id: row.conversationId, firstResponseAt: null }, data: { firstResponseAt: at } });
      // A staff reply (not an automatic message) stops the inbox reply clock.
      await stopReplyClock(tx, row.conversationId);
    }
    await writeAudit(tx, {
      actorId: row.sentById, action: "WHATSAPP_MESSAGE_SENT", entityType: "Client",
      entityId: row.conversation.clientId, branchId: row.conversation.branchId,
      metadata: { messageId: id, contentType: content.type, attachments: contentFileIds(content).length,
        ...(details.sentBy.startsWith("system:") ? { automatic: details.sentBy.slice(7) } : {}) },
    });
    return row.conversationId;
  });
  if (conversationId) await publishInboxChange({ conversationId });
}
