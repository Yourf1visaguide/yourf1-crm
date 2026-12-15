import { publishInboxChange } from "@/features/conversations/server/inbox-realtime";
import "server-only";

import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { confirmWhatsAppAcceptance } from "./whatsapp-acceptance";
import { logError } from "@/lib/log-error";
import { normalizePhone } from "@/lib/phone/normalize-phone";
import { getStorage } from "@/lib/storage";
import { Prisma } from "@/prisma/generated/prisma/client";
import type { MessageType } from "@/prisma/generated/prisma/enums";
import { getDecryptedIntegrationCredentials } from "@/features/branch-integrations/services/branch-integration-service";
import { isRetryableMetaCode } from "@/features/integrations/providers/meta/meta-error-explain";
import { recipientFields } from "@/features/integrations/providers/meta/wa-identity";
import { reportIntegrationProblem } from "@/features/integrations/core/integration-health";
import {
  WhatsAppApiError,
  postWhatsAppMessage,
  uploadWhatsAppMedia,
} from "@/features/integrations/providers/meta/whatsapp-cloud-api";

import {
  MEDIA_RULES,
  buildWhatsAppPayload,
  contentFileIds,
  contentPreview,
  isFreeForm,
  whatsappContentSchema,
  type WhatsAppContent,
} from "./whatsapp-message-content";

/**
 * THE way to send a WhatsApp message, from anywhere: the inbox (a person), reminders and
 * broadcasts (automatic). Callers own authentication/permissions; this function owns the rules:
 *
 *  - recipient: WhatsApp number -> primary phone -> WhatsApp user id (username-only contacts)
 *  - sends from the branch WhatsApp number the customer used last (else the branch's number)
 *  - 24-hour rule: free-form only within 24 h of the customer's last message on that number,
 *    otherwise an approved template is required
 *  - idempotency: the same `idempotencyKey` never sends twice (safe for retries and jobs)
 *  - the message is saved BEFORE calling Meta, then updated with Meta's id / the failure;
 *    delivery statuses arrive later via the webhook (whatsapp-status-handler)
 *  - inactive branch = read-only: nothing is sent
 *
 * Example (automatic reminder):
 *   await sendWhatsAppMessage({
 *     to: { clientId },
 *     content: { type: "template", name: "payment_reminder", language: "en", bodyParams: [name, "₹5,000"] },
 *     sender: { type: "system", reason: "payment-reminder-day-3" },
 *     idempotencyKey: `payment-reminder:${invoiceId}:day-3`,
 *   });
 */

const WINDOW_MS = 24 * 60 * 60 * 1000;

export const sendWhatsAppInputSchema = z
  .object({
    to: z.union([z.object({ clientId: z.string().min(1).max(50) }), z.object({ conversationId: z.string().min(1).max(50) })]),
    content: whatsappContentSchema,
    sender: z.discriminatedUnion("type", [
      z.object({ type: z.literal("user"), userId: z.string().min(1).max(50) }),
      z.object({ type: z.literal("system"), reason: z.string().trim().min(1).max(100) }),
    ]),
    // Required for automatic sends (reminders, broadcasts); recommended for the inbox
    // (client-generated per click) so a double submit sends once.
    idempotencyKey: z.string().trim().min(8).max(200).optional(),
    // Our ConversationMessage id of the message being replied to (same conversation).
    replyToMessageId: z.string().min(1).max(50).optional(),
    // What this message is about, e.g. { entityType: "Invoice", entityId }.
    reference: z.object({ entityType: z.string().max(50), entityId: z.string().max(50) }).optional(),
  })
  .refine((input) => input.sender.type === "user" || Boolean(input.idempotencyKey), {
    message: "Automatic sends must pass an idempotencyKey.",
    path: ["idempotencyKey"],
  });

export type SendWhatsAppInput = z.input<typeof sendWhatsAppInputSchema>;

export type SendWhatsAppErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "BRANCH_READ_ONLY"
  | "NO_WHATSAPP_NUMBER" // branch has no active WhatsApp integration
  | "NO_RECIPIENT" // client has no number and no WhatsApp user id
  | "OUTSIDE_24H_WINDOW"
  | "INVALID_MEDIA"
  | "DELIVERY_PENDING"
  | "PROVIDER_ERROR";

export class SendWhatsAppError extends Error {
  constructor(
    public readonly code: SendWhatsAppErrorCode,
    message: string,
    public readonly status: number,
    // True when trying again later may succeed (rate limits, Meta outage).
    public readonly retryable = false,
    public readonly messageId: string | null = null,
  ) {
    super(message);
    this.name = "SendWhatsAppError";
  }
}

export type SendWhatsAppResult = {
  messageId: string;
  wamid: string | null;
  status: "SENT" | "DELIVERED" | "READ" | "PENDING";
  // True when this idempotencyKey was already sent: nothing was sent again.
  duplicate: boolean;
};

export async function sendWhatsAppMessage(rawInput: SendWhatsAppInput): Promise<SendWhatsAppResult> {
  const parsed = sendWhatsAppInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new SendWhatsAppError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "Invalid message.", 400);
  }
  const input = parsed.data;

  // 2. Who and from where.
  const client = await loadClient(input.to);
  if (!client.branch.isActive) throw new SendWhatsAppError("BRANCH_READ_ONLY", "This branch is inactive. Its data is read-only.", 403);

  // Idempotency: an earlier attempt with this key decides what happens.
  const previous = input.idempotencyKey ? await findByIdempotencyKey(input.idempotencyKey) : null;
  if (previous) {
    const details = previous.details as { content?: unknown; sentBy?: string; replyToMessageId?: string } | null;
    const same = previous.conversationId === client.conversation?.id
      && previous.sentById === (input.sender.type === "user" ? input.sender.userId : null)
      && details?.sentBy === (input.sender.type === "user" ? "user" : "system:" + input.sender.reason)
      && details.replyToMessageId === input.replyToMessageId && isDeepStrictEqual(details.content, input.content)
      && previous.entityType === (input.reference?.entityType ?? null) && previous.entityId === (input.reference?.entityId ?? null);
    if (!same) throw new SendWhatsAppError("INVALID_INPUT", "This send key belongs to a different message.", 409);
    if (previous.status === "PENDING") throw new SendWhatsAppError("DELIVERY_PENDING", "Delivery is awaiting confirmation. Check the thread before sending again.", 409);
  }
  if (previous && previous.status !== "FAILED") {
    return { messageId: previous.id, wamid: previous.externalMessageId, status: asResultStatus(previous.status), duplicate: true };
  }
  if (previous && (previous.externalMessageId || !isRetryableMetaCode(previous.failureCode) || (previous.failureCode === null && !(previous.details as { attempt?: string } | null)?.attempt))) {
    throw new SendWhatsAppError("PROVIDER_ERROR", previous.failureReason ?? "Sending failed.", 502, false, previous.id);
  }

  // Re-normalized here so a number stored in an older format ("9876543210") is still sent with
  // its country code (+91...), never misread by Meta as another country.
  const recipient = recipientFields({
    phone: normalizePhone(client.whatsappPhone ?? client.normalizedPhone ?? client.conversation?.contactPhone ?? null),
    waUserId: client.whatsappUserId ?? client.conversation?.contactWaUserId ?? null,
  });
  if (!recipient) throw new SendWhatsAppError("NO_RECIPIENT", "This client has no WhatsApp number or WhatsApp user id.", 422);

  const endpoint = await pickEndpoint(client.branchId, client.conversation?.lastInboundEndpointId ?? null);

  // 3. 24-hour rule, per business number (the window is between the customer and that number).
  if (isFreeForm(input.content)) {
    const windowEnd = client.conversation ? await getFreeFormWindowEnd(client.conversation.id, endpoint.id) : null;
    if (!windowEnd) {
      throw new SendWhatsAppError("OUTSIDE_24H_WINDOW", "More than 24 hours since the customer's last WhatsApp message. Send an approved template instead.", 422);
    }
  }

  const replyToWamid = input.replyToMessageId ? await findReplyTarget(input.replyToMessageId, client.conversation?.id ?? null) : null;
  const files = await loadFiles(input.content, input.sender);

  // 4. Save first (status PENDING). The unique idempotencyKey makes a concurrent duplicate fail here.
  const attempt = randomUUID();
  const messageId = await saveOutgoing(input, client, endpoint.id, previous?.id ?? null, attempt, files);

  let dispatched = false;
  let accepted = false;
  try {
    const { credentials } = await getDecryptedIntegrationCredentials(endpoint.id);
    if (!credentials.accessToken) throw new SendWhatsAppError("NO_WHATSAPP_NUMBER", "The WhatsApp integration has no access token.", 422);

    const mediaIds: Record<string, string> = {};
    for (const file of files) {
      mediaIds[file.id] = await uploadWhatsAppMedia(endpoint.providerEndpointId, credentials.accessToken, {
        bytes: await readFile(file),
        mimeType: file.mimeType,
        fileName: file.originalName,
      });
    }

    const payload = {
      biz_opaque_callback_data: messageId + ":" + attempt,
      ...recipient,
      ...buildWhatsAppPayload(input.content, mediaIds, replyToWamid),
    };
    dispatched = true;
    const wamid = await postWhatsAppMessage(endpoint.providerEndpointId, credentials.accessToken, payload);
    accepted = true;
    await confirmWhatsAppAcceptance(messageId, attempt, endpoint.id, wamid, new Date());
    return { messageId, wamid, status: "SENT", duplicate: false };
  } catch (error) {
    if (dispatched && (accepted || !(error instanceof WhatsAppApiError && error.definitelyRejected))) {
      await publishInboxChange({ messageId }, "messages");
      // The provider may have accepted this send. Only a signed delivery receipt may settle it.
      throw new SendWhatsAppError("DELIVERY_PENDING", "Delivery is awaiting confirmation. Check the thread before sending again.", 503, false, messageId);
    }
    await recordFailure(messageId, endpoint.id, error);
    if (error instanceof SendWhatsAppError) throw error;
    if (error instanceof WhatsAppApiError) {
      throw new SendWhatsAppError("PROVIDER_ERROR", error.explanation.summary, 502, error.explanation.retryable, messageId);
    }
    throw new SendWhatsAppError("PROVIDER_ERROR", "Sending failed. It can be retried.", 502, true, messageId);
  }
}

// ---------------------------------------------------------------------------

async function findByIdempotencyKey(key: string) {
  return prisma.conversationMessage.findUnique({
    where: { idempotencyKey: key },
    select: { id: true, status: true, externalMessageId: true, failureCode: true, failureReason: true, conversationId: true, details: true, sentById: true, entityId: true, entityType: true },
  });
}

function asResultStatus(status: string): SendWhatsAppResult["status"] {
  return status === "DELIVERED" || status === "READ" || status === "SENT" ? status : "PENDING";
}

async function loadClient(to: { clientId: string } | { conversationId: string }) {
  const select = {
    id: true,
    branchId: true,
    normalizedPhone: true,
    whatsappPhone: true,
    whatsappUserId: true,
    branch: { select: { isActive: true } },
    conversation: { select: { id: true, contactPhone: true, contactWaUserId: true, lastInboundEndpointId: true } },
  } satisfies Prisma.ClientSelect;

  const client =
    "clientId" in to
      ? await prisma.client.findUnique({ where: { id: to.clientId }, select })
      : (await prisma.conversation.findUnique({ where: { id: to.conversationId }, select: { client: { select } } }))?.client;

  if (!client || !client.branchId || !client.branch) throw new SendWhatsAppError("NOT_FOUND", "Client or conversation not found.", 404);
  return { ...client, branchId: client.branchId, branch: client.branch };
}

/**
 * The WhatsApp number a message to this conversation goes out from: the one the customer wrote
 * to last (if still active in the branch), else the branch's first active number. Null = none.
 * Exported so the inbox shows exactly what sending will do.
 */
export async function resolveSendEndpoint(branchId: string, preferredId: string | null) {
  const endpoints = await prisma.branchIntegrationEndpoint.findMany({
    where: { branchId, provider: "META_WHATSAPP", isActive: true },
    orderBy: { createdAt: "asc" },
    select: { id: true, providerEndpointId: true },
  });
  return endpoints.find((item) => item.id === preferredId) ?? endpoints[0] ?? null;
}

/**
 * End of the 24-hour customer-service window for this conversation on that number, or null when
 * closed (only templates allowed). The window is between the customer and one business number.
 */
export async function getFreeFormWindowEnd(conversationId: string, endpointId: string): Promise<Date | null> {
  const lastInbound = await prisma.conversationMessage.findFirst({
    where: { conversationId, channel: "WHATSAPP", direction: "INBOUND", endpointId },
    orderBy: { messageAt: "desc" },
    select: { messageAt: true },
  });
  if (!lastInbound) return null;
  const end = new Date(lastInbound.messageAt.getTime() + WINDOW_MS);
  return end.getTime() > Date.now() ? end : null;
}

async function pickEndpoint(branchId: string, preferredId: string | null) {
  const endpoint = await resolveSendEndpoint(branchId, preferredId);
  if (!endpoint) throw new SendWhatsAppError("NO_WHATSAPP_NUMBER", "This branch has no active WhatsApp number. Add one in Integrations.", 422);
  return endpoint;
}

async function findReplyTarget(messageId: string, conversationId: string | null): Promise<string | null> {
  const target = await prisma.conversationMessage.findUnique({
    where: { id: messageId },
    select: { conversationId: true, channel: true, externalMessageId: true },
  });
  // Only a WhatsApp message of the same conversation can be quoted.
  if (!target || target.conversationId !== conversationId || target.channel !== "WHATSAPP") {
    throw new SendWhatsAppError("INVALID_INPUT", "The replied-to message is not part of this conversation.", 400);
  }
  return target.externalMessageId;
}

type SendableFile = { id: string; driver: string; storageKey: string; mimeType: string; sizeBytes: number; originalName: string };

/**
 * Which files may be sent:
 *  - a person: only their OWN WhatsApp attachment uploads (never other records' files);
 *  - an automatic job: saved (attached) files, e.g. an invoice PDF.
 * Type and size are checked against Meta's limits.
 */
async function loadFiles(content: WhatsAppContent, sender: { type: "user"; userId: string } | { type: "system"; reason: string }): Promise<SendableFile[]> {
  const ids = contentFileIds(content);
  if (ids.length === 0) return [];

  const kind = content.type === "media" ? content.kind : content.type === "template" && content.header && content.header.type !== "text" ? content.header.type : null;
  const rules = kind ? MEDIA_RULES[kind] : null;

  const files = await prisma.storedFile.findMany({
    where: { id: { in: ids } },
    select: { id: true, driver: true, storageKey: true, mimeType: true, sizeBytes: true, originalName: true, attachedAt: true, uploadedById: true, purpose: true },
  });

  for (const id of ids) {
    const file = files.find((item) => item.id === id);
    const allowed =
      file &&
      (sender.type === "user"
        ? file.purpose === "WHATSAPP_ATTACHMENT" && file.uploadedById === sender.userId
        : file.attachedAt !== null);
    if (!file || !allowed) throw new SendWhatsAppError("INVALID_MEDIA", "File not found.", 404);
    if (rules && (!rules.mimeTypes.includes(file.mimeType) || file.sizeBytes > rules.maxBytes)) {
      throw new SendWhatsAppError("INVALID_MEDIA", `WhatsApp does not accept this ${kind} (type ${file.mimeType}, max ${Math.round((rules.maxBytes) / 1024 / 1024)} MB).`, 422);
    }
  }
  return files;
}

async function readFile(file: SendableFile): Promise<Uint8Array> {
  const stream = await getStorage(file.driver).get(file.storageKey);
  if (!stream) throw new SendWhatsAppError("INVALID_MEDIA", "File is missing from storage.", 404);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const MESSAGE_TYPE: Record<WhatsAppContent["type"], MessageType | null> = { text: "TEXT", buttons: "INTERACTIVE", template: "TEMPLATE", media: null };

function messageTypeOf(content: WhatsAppContent): MessageType {
  if (content.type === "media") return ({ image: "IMAGE", document: "DOCUMENT", video: "VIDEO", audio: "AUDIO" } as const)[content.kind];
  return MESSAGE_TYPE[content.type] as MessageType;
}

/** Creates the PENDING row (or re-arms a retryable FAILED row with the same key). */
async function saveOutgoing(
  input: z.infer<typeof sendWhatsAppInputSchema>,
  client: { id: string; branchId: string },
  endpointId: string,
  retryOfMessageId: string | null,
  attempt: string,
  files: SendableFile[],
): Promise<string> {
  const data = {
    endpointId,
    ...(input.content.type === "media" && files[0] ? { storageKey: files[0].storageKey, fileName: files[0].originalName, mimeType: files[0].mimeType } : {}),
    type: messageTypeOf(input.content),
    body: contentPreview(input.content),
    templateName: input.content.type === "template" ? input.content.name : null,
    // What was sent (no secrets, no file bytes) + who/why for automatic sends.
    details: {
      attempt,
      content: input.content,
      sentBy: input.sender.type === "system" ? `system:${input.sender.reason}` : "user",
      ...(input.replyToMessageId ? { replyToMessageId: input.replyToMessageId } : {}),
    } as Prisma.InputJsonValue,
    sentById: input.sender.type === "user" ? input.sender.userId : null,
    entityType: input.reference?.entityType ?? null,
    entityId: input.reference?.entityId ?? null,
  };

  if (retryOfMessageId) {
    // Only one retry can claim a FAILED row.
    const { count } = await prisma.conversationMessage.updateMany({
      where: { id: retryOfMessageId, status: "FAILED" },
      data: { ...data, status: "PENDING", failureCode: null, failureReason: null, failedAt: null },
    });
    if (count !== 1) throw new SendWhatsAppError("INVALID_INPUT", "This message is already being retried.", 409);
    return retryOfMessageId;
  }

  try {
    return await prisma.$transaction(async (tx) => {
      // Outbound-first contact (e.g. a reminder to someone who never wrote): create the conversation.
      const conversation = await tx.conversation.upsert({
        where: { clientId: client.id },
        create: { clientId: client.id, branchId: client.branchId },
        update: {},
        select: { id: true },
      });
      if (files.length) await tx.storedFile.updateMany({ where: { id: { in: files.map((file) => file.id) }, attachedAt: null }, data: { attachedAt: new Date() } });
      const message = await tx.conversationMessage.create({
        data: {
          ...data,
          conversationId: conversation.id,
          channel: "WHATSAPP",
          direction: "OUTBOUND",
          status: "PENDING",
          idempotencyKey: input.idempotencyKey ?? null,
        },
        select: { id: true },
      });
      return message.id;
    });
  } catch (error) {
    // Same idempotencyKey saved by a parallel call: that call sends it.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && input.idempotencyKey) {
      throw new SendWhatsAppError("INVALID_INPUT", "This message is already being sent.", 409);
    }
    throw error;
  }
}

async function recordFailure(messageId: string, endpointId: string, error: unknown) {
  const explanation = error instanceof WhatsAppApiError ? error.explanation : null;
  const reason =
    explanation?.summary ?? (error instanceof SendWhatsAppError ? error.message : "Sending failed (network or unexpected error).");

  const updated = await prisma.conversationMessage
    .updateMany({
      where: { id: messageId, status: "PENDING", externalMessageId: null },
      data: { status: "FAILED", failedAt: new Date(), failureCode: explanation?.code ?? null, failureReason: reason },
    })
    .catch((storeError) => { logError("whatsapp.record_failure", storeError); return null; });
  if (updated?.count) await publishInboxChange({ messageId }, "messages");

  // Token/permission/registration problems show on the integrations page.
  if (explanation?.integrationProblem) {
    await reportIntegrationProblem(endpointId, explanation.summary).catch(() => undefined);
  }
}
