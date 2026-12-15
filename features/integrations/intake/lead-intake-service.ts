import "server-only";

import { normalizePhone } from "@/lib/phone/normalize-phone";
import { generateRecordCode } from "@/lib/record-code";
import { notify, notificationTransaction } from "@/lib/notifications/notify";
import { publishInboxChange } from "@/features/conversations/server/inbox-realtime";
import { leadProfileLink } from "@/features/client-profile/links";
import { stripMarkup } from "@/lib/validation/text";
import { writeAudit } from "@/lib/audit/audit";
import type { Prisma } from "@/prisma/generated/prisma/client";
import { LeadAssignmentType, LeadStatus } from "@/prisma/generated/prisma/enums";

import { PermanentIntegrationError, type IntakeInput, type ResolvedEndpoint } from "../core/types";
import { pickLeastLoadedTelecaller } from "./auto-assign";
import { addInboundConversationEntry } from "./conversation-writer";

export type IntakeResult =
  | { outcome: "LEAD_CREATED"; leadId: string; messageId: string | null }
  // Known contact: entry added to its conversation (WhatsApp / Facebook), no new lead.
  | { outcome: "KNOWN_CONTACT"; leadId: null; messageId: string }
  // Known contact and nothing to record (IVR): skipped completely.
  | { outcome: "IGNORED"; leadId: null; messageId: null };

const MAX_NAME_LENGTH = 100;
const MAX_USERNAME_LENGTH = 100;

type Identity = {
  phone: string | null; // E.164
  waUserId: string | null;
  waUsername: string | null;
  phoneIsWhatsApp: boolean;
};

const clientIdentitySelect = {
  id: true,
  phone: true,
  normalizedPhone: true,
  whatsappPhone: true,
  whatsappUserId: true,
  whatsappUsername: true,
} satisfies Prisma.ClientSelect;

type ClientIdentity = Prisma.ClientGetPayload<{ select: typeof clientIdentitySelect }>;

/**
 * The common "lead point" for every channel (WhatsApp, Lead Ads, IVR, future ones).
 *
 * Rule (agreed): a NEW contact in this branch -> Client + Lead (+ auto-assigned telecaller).
 * A KNOWN contact never creates a lead automatically; reception creates repeat leads by hand.
 * A WhatsApp username-only contact (no number) also becomes a lead: the telecaller replies on
 * WhatsApp until the number is known.
 *
 * Matching (same branch): WhatsApp user id -> WhatsApp number -> primary phone.
 * Duplicate safety: advisory locks on every identity key of the person (sorted, so two events
 * cannot deadlock), plus unique indexes on Client as the database backstop.
 */
export async function runLeadIntake(input: IntakeInput, endpoint: ResolvedEndpoint): Promise<IntakeResult> {
  const identity = resolveIdentity(input);
  const name = cleanName(input.contactName);
  const branchId = endpoint.branchId;

  const result = await notificationTransaction<IntakeResult>(
    async (tx) => {
      for (const key of lockKeys(branchId, identity)) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
      }

      const existing = await findClient(tx, branchId, identity);

      if (existing) {
        // Fill in WhatsApp details we did not have (e.g. the number of a username-only contact).
        await backfillIdentity(tx, branchId, existing, identity);

        if (!input.conversationEntry) return { outcome: "IGNORED", leadId: null, messageId: null };

        const messageId = await addInboundConversationEntry(tx, {
          branchId,
          clientId: existing.id,
          contact: conversationContact(identity, name),
          newLeadId: null,
          endpointId: endpoint.id,
          entry: input.conversationEntry,
        });

        // A WhatsApp reply from a known person: tell whoever is working their lead(s).
        // One notification per person per conversation (refreshed, never piled up).
        if (input.conversationEntry.channel === "WHATSAPP") {
          const assignees = await tx.leadAssignment.findMany({
            where: { endedAt: null, lead: { clientId: existing.id } },
            select: { assignedToId: true },
            distinct: ["assignedToId"],
          });
          if (assignees.length > 0) {
            await notify(tx, {
              event: "CONVERSATION_NEW_MESSAGE",
              title: "New WhatsApp reply",
              message: `${name ?? "A client"} sent a WhatsApp message.`,
              branchId,
              assigneeIds: assignees.map((row) => row.assignedToId),
              context: { studentName: name, branchName: await branchName(tx, branchId) },
              link: "/inbox",
              entity: { type: "Client", id: existing.id },
              dedupeKey: `whatsapp-reply:${existing.id}`,
            });
          }
        }

        return { outcome: "KNOWN_CONTACT", leadId: null, messageId };
      }

      // New contact: only what the channel gave us; staff complete the rest later.
      const client = await tx.client.create({
        data: {
          clientCode: generateRecordCode("CLI"),
          branchId,
          givenName: name,
          email: cleanEmail(input.contactEmail),
          phone: identity.phone,
          normalizedPhone: identity.phone,
          whatsappPhone: identity.phoneIsWhatsApp ? identity.phone : null,
          whatsappUserId: identity.waUserId,
          whatsappUsername: identity.waUsername,
        },
        select: { id: true },
      });

      const assigneeId = await pickLeastLoadedTelecaller(tx, branchId);
      const status = assigneeId ? LeadStatus.TELECALLERASSIGNED : LeadStatus.NEW;
      const messageOnly = !identity.phone;

      // No Application here: the visa type is unknown until the telecaller talks to the person.
      const lead = await tx.lead.create({
        data: {
          leadCode: generateRecordCode("LEAD"),
          source: input.leadSource,
          status,
          clientId: client.id,
          branchId,
        },
        select: { id: true, leadCode: true },
      });

      await tx.leadSourceRef.create({
        data: {
          leadId: lead.id,
          provider: input.provider,
          endpointId: endpoint.id,
          subjectId: input.sourceRef.subjectId,
          details: input.sourceRef.details,
        },
      });

      if (assigneeId) {
        await tx.leadAssignment.create({
          data: {
            leadId: lead.id,
            assignedToId: assigneeId,
            assignedById: null,
            source: "SYSTEM",
            type: LeadAssignmentType.TELECALLING,
            note: messageOnly
              ? "Auto-assigned. WhatsApp username only (no number yet): reply on WhatsApp."
              : "Auto-assigned (least-loaded telecaller)",
          },
        });
      }

      await tx.leadStatusHistory.create({
        data: {
          leadId: lead.id,
          toStatus: status,
          changedById: null,
          source: "SYSTEM",
          reason: [
            `Created from ${input.leadSource.toLowerCase()}`,
            assigneeId ? "auto-assigned" : "no telecaller available",
            messageOnly ? "no phone number yet (WhatsApp username)" : null,
          ]
            .filter(Boolean)
            .join("; "),
        },
      });

      await writeAudit(tx, {
        actorId: null,
        action: "LEAD_CREATED",
        entityType: "Lead",
        entityId: lead.id,
        branchId,
        metadata: {
          leadCode: lead.leadCode,
          clientId: client.id,
          via: input.provider,
          endpointId: endpoint.id,
          assignedToId: assigneeId,
          messageOnly,
        },
      });

      const messageId = input.conversationEntry
        ? await addInboundConversationEntry(tx, {
            branchId,
            clientId: client.id,
            contact: conversationContact(identity, name),
            newLeadId: lead.id,
            endpointId: endpoint.id,
            entry: input.conversationEntry,
          })
        : null;

      // Notifications in the same transaction (none if the lead is not saved).
      const context = { studentName: name, leadCode: lead.leadCode, branchName: await branchName(tx, branchId) };
      const channel = SOURCE_LABEL[input.leadSource] ?? input.leadSource.toLowerCase();
      await notify(tx, {
        event: "LEAD_NEW",
        title: "New lead",
        message: `${name ?? "A new contact"} came in from ${channel}.`,
        branchId,
        context,
        link: leadProfileLink(client.id, lead.id),
        entity: { type: "Lead", id: lead.id },
      });
      if (assigneeId) {
        await notify(tx, {
          event: "LEAD_ASSIGNED_TELECALLING",
          title: "New lead assigned",
          message: messageOnly
            ? `${name ?? "A WhatsApp contact"} (${channel}) has been assigned to you. No phone number yet: reply on WhatsApp.`
            : `${name ?? "A new contact"} (${channel}) has been assigned to you. Please call.`,
          branchId,
          assigneeIds: [assigneeId],
          context,
          link: leadProfileLink(client.id, lead.id),
          entity: { type: "Lead", id: lead.id },
        });
      }

      return { outcome: "LEAD_CREATED", leadId: lead.id, messageId };
    },
    // Locks may wait for a parallel event of the same person; allow a little more than the default.
    { maxWait: 10_000, timeout: 20_000 },
  );
  if (result.messageId) await publishInboxChange({ messageId: result.messageId });
  return result;
}

const SOURCE_LABEL: Partial<Record<string, string>> = {
  WHATSAPP: "WhatsApp",
  FACEBOOK: "Facebook",
  INSTAGRAM: "Instagram",
  IVR: "an IVR call",
};

async function branchName(tx: Prisma.TransactionClient, branchId: string): Promise<string | null> {
  return (await tx.branch.findUnique({ where: { id: branchId }, select: { name: true } }))?.name ?? null;
}

function resolveIdentity(input: IntakeInput): Identity {
  const phone = input.rawPhone ? normalizePhone(input.rawPhone) : null;
  const waUserId = input.whatsapp?.userId?.trim() || null;

  // A phone was given but is not a valid number: cannot be stored or contacted.
  if (input.rawPhone && !phone && !waUserId) {
    throw new PermanentIntegrationError("Contact phone number is invalid.");
  }
  if (!phone && !waUserId) {
    throw new PermanentIntegrationError("Contact has neither a phone number nor a WhatsApp user id.");
  }

  return {
    phone,
    waUserId,
    waUsername: input.whatsapp?.username?.trim().replace(/^@/, "").slice(0, MAX_USERNAME_LENGTH) || null,
    phoneIsWhatsApp: Boolean(phone && input.whatsapp?.phoneIsWhatsApp),
  };
}

/** One lock per identity key, sorted so two events of the same person cannot deadlock. */
function lockKeys(branchId: string, identity: Identity): string[] {
  const keys = [
    identity.phone ? `lead-intake:${branchId}:phone:${identity.phone}` : null,
    identity.waUserId ? `lead-intake:${branchId}:wa:${identity.waUserId}` : null,
  ].filter((key): key is string => key !== null);
  return keys.sort();
}

/** Same person in this branch: WhatsApp user id first, then WhatsApp number, then primary phone. */
async function findClient(tx: Prisma.TransactionClient, branchId: string, identity: Identity): Promise<ClientIdentity | null> {
  const or: Prisma.ClientWhereInput[] = [];
  if (identity.waUserId) or.push({ whatsappUserId: identity.waUserId });
  if (identity.phone) or.push({ whatsappPhone: identity.phone }, { normalizedPhone: identity.phone });

  const matches = await tx.client.findMany({ where: { branchId, OR: or }, select: clientIdentitySelect, take: 5 });

  return (
    matches.find((client) => identity.waUserId && client.whatsappUserId === identity.waUserId) ??
    matches.find((client) => identity.phone && client.whatsappPhone === identity.phone) ??
    matches.find((client) => identity.phone && client.normalizedPhone === identity.phone) ??
    null
  );
}

/**
 * Adds WhatsApp details the client is missing. Never overwrites a value staff entered, and
 * skips a value another client in the branch already holds (that needs a human to merge).
 */
async function backfillIdentity(tx: Prisma.TransactionClient, branchId: string, client: ClientIdentity, identity: Identity) {
  const data: Prisma.ClientUpdateInput = {};

  if (identity.waUserId && !client.whatsappUserId && !(await isTaken(tx, branchId, client.id, { whatsappUserId: identity.waUserId }))) {
    data.whatsappUserId = identity.waUserId;
  }
  if (identity.waUsername && !client.whatsappUsername) data.whatsappUsername = identity.waUsername;

  if (identity.phone && identity.phoneIsWhatsApp && !client.whatsappPhone && !(await isTaken(tx, branchId, client.id, { whatsappPhone: identity.phone }))) {
    data.whatsappPhone = identity.phone;
  }
  // A username-only contact whose number WhatsApp now sends: it also becomes the calling number.
  if (identity.phone && !client.normalizedPhone && !(await isTaken(tx, branchId, client.id, { normalizedPhone: identity.phone }))) {
    data.phone = identity.phone;
    data.normalizedPhone = identity.phone;
  }

  if (Object.keys(data).length > 0) await tx.client.update({ where: { id: client.id }, data });
}

async function isTaken(tx: Prisma.TransactionClient, branchId: string, clientId: string, where: Prisma.ClientWhereInput) {
  const other = await tx.client.findFirst({ where: { branchId, id: { not: clientId }, ...where }, select: { id: true } });
  return Boolean(other);
}

function conversationContact(identity: Identity, name: string | null) {
  return { phone: identity.phone, waUserId: identity.waUserId, username: identity.waUsername, name };
}

// Keep only a plausible address; a malformed one is dropped rather than stored.
function cleanEmail(value: string | null | undefined): string | null {
  const email = value?.trim().toLowerCase();
  return email && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function cleanName(value: string | null): string | null {
  // Strip control characters and < > (markup); keep letters/emoji people use in WhatsApp names.
  const cleaned = value ? stripMarkup(value.replace(/[\u0000-\u001f\u007f]/g, " ")).replace(/\s+/g, " ").trim() : undefined;
  return cleaned ? cleaned.slice(0, MAX_NAME_LENGTH) : null;
}
