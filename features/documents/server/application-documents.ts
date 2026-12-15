import "server-only";

import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { hasPermission } from "@/lib/auth/branch-access";
import { notify, notificationTransaction } from "@/lib/notifications/notify";
import { prisma } from "@/lib/prisma";
import { attachStoredFile } from "@/lib/uploads/upload-service";
import type { Prisma } from "@/prisma/generated/prisma/client";
import type { ApplicationDocumentStatus } from "@/prisma/generated/prisma/enums";
import { leadProfileLink } from "@/features/client-profile/links";
import { assertProfileWritable, requireProfileAccess } from "@/features/client-profile/server/profile-access";

import { DOCUMENT_STATUS, newDocumentKey } from "../document-config";
import type { AddDocumentInput, DocumentChecklist, ReviewDocumentInput } from "../schemas";
import { addMissingListItems, countMissingListItems, ensureChecklist } from "./checklist";

/**
 * Documents tab of the client profile (converted leads only).
 *  - See: DOCUMENT_READ (Reception, Filing, Admin) on a lead they may see.
 *  - Upload / add: DOCUMENT_UPLOAD (Reception, Filing, Admin).
 *  - Verify / reject / missing / not required: DOCUMENT_VERIFY (Filing, Admin) — owner's rule.
 * Files are never overwritten: each upload is a new version. Files are served only through
 * /api/clients/[id]/documents/files/[versionId] after the same access check.
 */

type Tx = Prisma.TransactionClient;

const personName = { select: { name: true } } as const;

/** The selected lead (one this person may see), converted, with its application. */
async function checklistContext(clientId: string, leadId: string, permission: "DOCUMENT_READ" | "DOCUMENT_UPLOAD" | "DOCUMENT_VERIFY") {
  const access = await requireProfileAccess(clientId, permission);
  const lead = access.visibleLeads.find((item) => item.id === leadId);
  if (!lead) throw new ApiError("NOT_FOUND", "Lead not found.", 404);
  const application = lead.status === "CONVERTED" ? lead.originatedApplication : null;
  return { ...access, lead, application };
}

/** One checklist item on a lead this person may see (converted). */
async function documentContext(clientId: string, documentId: string, permission: "DOCUMENT_UPLOAD" | "DOCUMENT_VERIFY") {
  const access = await requireProfileAccess(clientId, permission);
  const document = await prisma.applicationDocument.findUnique({
    where: { id: documentId },
    select: { id: true, name: true, status: true, applicationId: true, versions: { orderBy: { versionNo: "desc" }, take: 1, select: { id: true, rejectedAt: true } } },
  });
  const lead = document && access.visibleLeads.find((item) => item.originatedApplication?.id === document.applicationId && item.status === "CONVERTED");
  if (!document || !lead) throw new ApiError("NOT_FOUND", "Document not found.", 404);
  assertProfileWritable(access.client);
  return { ...access, lead, document };
}

async function studentContext(tx: Tx, clientId: string, lead: { id: string; leadCode: string }) {
  const client = await tx.client.findUnique({ where: { id: clientId }, select: { givenName: true, surname: true, branch: { select: { name: true } } } });
  const studentName = [client?.givenName, client?.surname].map((part) => part?.trim()).filter(Boolean).join(" ") || "A client";
  return { studentName, context: { studentName, leadCode: lead.leadCode, branchName: client?.branch?.name ?? null }, link: leadProfileLink(clientId, lead.id, { tab: "documents" }) };
}

// ---------------------------------------------------------------------------------------- list

export async function listDocuments(clientId: string, leadId: string): Promise<DocumentChecklist> {
  const { actor, client, application } = await checklistContext(clientId, leadId, "DOCUMENT_READ");
  if (!application) return { state: "not_converted" };

  // Older converted applications get their checklist the first time it is opened.
  await prisma.$transaction((tx) => ensureChecklist(tx, application.id));

  const [details, rows, fromListAvailable] = await Promise.all([
    prisma.application.findUnique({ where: { id: application.id }, select: { applicationCode: true, type: true } }),
    prisma.applicationDocument.findMany({
      where: { applicationId: application.id },
      orderBy: [{ requirement: { sortOrder: "asc" } }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        description: true,
        purpose: true,
        requirementId: true,
        otherDetails: true,
        status: true,
        statusNote: true,
        verifiedAt: true,
        verifiedBy: personName,
        nextReminderAt: true,
        requirement: { select: { alertWhenMissing: true } },
        versions: {
          orderBy: { versionNo: "desc" },
          select: {
            id: true,
            versionNo: true,
            uploadedAt: true,
            uploadedBy: personName,
            rejectedAt: true,
            rejectedBy: personName,
            rejectionReason: true,
            file: { select: { originalName: true, mimeType: true, sizeBytes: true } },
          },
        },
      },
    }),
    countMissingListItems(prisma, application.id, application.type),
  ]);

  const writable = !client.branch || client.branch.isActive;
  const may = (permission: "DOCUMENT_UPLOAD" | "DOCUMENT_VERIFY") => writable && hasPermission(actor.roles, permission);
  return {
    state: "ready",
    applicationType: details?.type ?? application.type,
    applicationCode: details?.applicationCode ?? "",
    canUpload: may("DOCUMENT_UPLOAD"),
    canVerify: may("DOCUMENT_VERIFY"),
    canAdd: may("DOCUMENT_UPLOAD"),
    fromListAvailable,
    items: rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      purpose: row.purpose,
      isOther: row.requirementId === null && row.otherDetails !== null,
      otherDetails: row.otherDetails,
      alertWhenMissing: row.requirement?.alertWhenMissing ?? false,
      status: row.status,
      statusNote: row.statusNote,
      verifiedAt: row.verifiedAt?.toISOString() ?? null,
      verifiedBy: row.verifiedBy?.name ?? null,
      nextReminderAt: row.nextReminderAt?.toISOString() ?? null,
      versions: row.versions.map((version) => ({
        id: version.id,
        versionNo: version.versionNo,
        fileName: version.file.originalName,
        mimeType: version.file.mimeType,
        sizeBytes: version.file.sizeBytes,
        uploadedBy: version.uploadedBy?.name ?? null,
        uploadedAt: version.uploadedAt.toISOString(),
        rejectedAt: version.rejectedAt?.toISOString() ?? null,
        rejectedBy: version.rejectedBy?.name ?? null,
        rejectionReason: version.rejectionReason,
      })),
    })),
  };
}

// -------------------------------------------------------------------------------------- upload

/** A new file for a checklist item (a new version; earlier files stay as history). */
export async function uploadDocumentVersion(clientId: string, documentId: string, fileId: string) {
  const { actor, client, lead, document } = await documentContext(clientId, documentId, "DOCUMENT_UPLOAD");

  return notificationTransaction(async (tx) => {
    // One upload at a time per item (version numbers stay in order).
    await tx.$queryRaw`SELECT id FROM "ApplicationDocument" WHERE id = ${document.id} FOR UPDATE`;
    await attachStoredFile(tx, { fileId, purpose: "APPLICATION_DOCUMENT", actorId: actor.id });
    const last = await tx.applicationDocumentVersion.findFirst({ where: { documentId: document.id }, orderBy: { versionNo: "desc" }, select: { versionNo: true } });
    const versionNo = (last?.versionNo ?? 0) + 1;
    const version = await tx.applicationDocumentVersion.create({
      data: { documentId: document.id, versionNo, fileId, uploadedById: actor.id },
      select: { id: true },
    });
    // Waiting for Filing again (also after a rejection); alerts stop while it is received.
    await tx.applicationDocument.update({
      where: { id: document.id },
      data: { status: "RECEIVED", statusNote: null, verifiedAt: null, verifiedById: null, nextReminderAt: null },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      action: "DOCUMENT_UPLOADED",
      entityType: "Client",
      entityId: clientId,
      branchId: client.branchId,
      metadata: { documentId: document.id, document: document.name, versionNo, leadCode: lead.leadCode, fromStatus: document.status, toStatus: "RECEIVED" },
    });
    const who = await studentContext(tx, clientId, lead);
    await notify(tx, {
      event: "DOCUMENT_UPLOADED",
      title: `Document to check: ${document.name}`,
      message: `${who.studentName}: ${document.name}${versionNo > 1 ? ` (new file, version ${versionNo})` : ""} was uploaded. Please verify it.`,
      branchId: client.branchId,
      actorId: actor.id,
      context: { ...who.context, detail: document.name },
      link: who.link,
      entity: { type: "Lead", id: lead.id },
    });
    return { id: version.id, versionNo };
  });
}

// -------------------------------------------------------------------------------------- review

/** Filing: verify / reject (reason) / mark missing / not required (reason) / reopen. */
export async function reviewDocument(clientId: string, documentId: string, input: ReviewDocumentInput) {
  const { actor, client, lead, document } = await documentContext(clientId, documentId, "DOCUMENT_VERIFY");
  const latest = document.versions[0] ?? null;
  const now = new Date();

  const unverify = { verifiedAt: null, verifiedBy: { disconnect: true } } as const;
  let toStatus: ApplicationDocumentStatus;
  let data: Prisma.ApplicationDocumentUpdateInput;
  let action: string;
  let note: string | null = null;
  switch (input.action) {
    case "verify":
      if (!latest || latest.rejectedAt) throw new ApiError("BAD_REQUEST", "Upload the document first, then verify it.", 400);
      if (document.status === "VERIFIED") throw new ApiError("BAD_REQUEST", "This document is already verified.", 400);
      toStatus = "VERIFIED";
      data = { statusNote: null, verifiedAt: now, verifiedBy: { connect: { id: actor.id } }, nextReminderAt: null };
      action = "DOCUMENT_VERIFIED";
      break;
    case "reject":
      if (!latest || latest.rejectedAt) throw new ApiError("BAD_REQUEST", "There is no new file to reject.", 400);
      note = input.reason.trim();
      // Back to "waiting": chased again from now on if it is an alert item.
      toStatus = "PENDING";
      data = { statusNote: `Rejected: ${note}`, ...unverify, trackingStartedAt: now, nextReminderAt: null };
      action = "DOCUMENT_REJECTED";
      break;
    case "missing":
      if (document.status === "MISSING") throw new ApiError("BAD_REQUEST", "This document is already marked missing.", 400);
      note = input.reason?.trim() || null;
      toStatus = "MISSING";
      data = { statusNote: note, ...unverify };
      action = "DOCUMENT_MARKED_MISSING";
      break;
    case "not_required":
      if (document.status === "NOT_REQUIRED") throw new ApiError("BAD_REQUEST", "This document is already marked not required.", 400);
      note = input.reason.trim();
      toStatus = "NOT_REQUIRED";
      data = { statusNote: note, ...unverify, nextReminderAt: null };
      action = "DOCUMENT_NOT_REQUIRED";
      break;
    case "reopen":
      if (document.status === "PENDING" || document.status === "RECEIVED") throw new ApiError("BAD_REQUEST", "This document is already open.", 400);
      // A file that is still valid goes back to "to check"; otherwise "waiting".
      toStatus = latest && !latest.rejectedAt ? "RECEIVED" : "PENDING";
      data = { statusNote: null, ...unverify, trackingStartedAt: now, nextReminderAt: null };
      action = "DOCUMENT_REOPENED";
      break;
  }

  await notificationTransaction(async (tx) => {
    // Guard against a stale screen: the status must still be what this person saw.
    const { count } = await tx.applicationDocument.updateMany({ where: { id: document.id, status: document.status }, data: { updatedAt: now } });
    if (count !== 1) throw new ApiError("CONFLICT", "This document was just changed by someone else. Refresh and try again.", 409);
    await tx.applicationDocument.update({ where: { id: document.id }, data: { ...data, status: toStatus } });
    if (input.action === "reject" && latest) {
      await tx.applicationDocumentVersion.update({ where: { id: latest.id }, data: { rejectedAt: now, rejectedById: actor.id, rejectionReason: note } });
    }

    await writeAudit(tx, {
      actorId: actor.id,
      action,
      entityType: "Client",
      entityId: clientId,
      branchId: client.branchId,
      metadata: { documentId: document.id, document: document.name, leadCode: lead.leadCode, fromStatus: document.status, toStatus, reason: note },
    });

    if (input.action === "reject") {
      const who = await studentContext(tx, clientId, lead);
      await notify(tx, {
        event: "DOCUMENT_REJECTED",
        title: `New file needed: ${document.name}`,
        message: `${who.studentName}: ${document.name} was rejected (${note}). Please collect a new one from the student.`,
        branchId: client.branchId,
        actorId: actor.id,
        context: { ...who.context, detail: document.name },
        link: who.link,
        entity: { type: "Lead", id: lead.id },
      });
    }
  });
  return { id: document.id, status: toStatus, label: DOCUMENT_STATUS[toStatus].label };
}

// ----------------------------------------------------------------------------------------- add

/** "Add from list" (items added to Settings later) or an "Other" document (what + why required). */
export async function addDocuments(clientId: string, input: AddDocumentInput) {
  const { actor, client, lead, application } = await checklistContext(clientId, input.leadId, "DOCUMENT_UPLOAD");
  if (!application) throw new ApiError("BAD_REQUEST", "Documents start when the lead is converted.", 400);
  assertProfileWritable(client);

  return prisma.$transaction(async (tx) => {
    if (input.kind === "from_list") {
      const added = await addMissingListItems(tx, application.id, application.type);
      if (added > 0) {
        await writeAudit(tx, {
          actorId: actor.id,
          action: "DOCUMENTS_ADDED_FROM_LIST",
          entityType: "Client",
          entityId: clientId,
          branchId: client.branchId,
          metadata: { added, leadCode: lead.leadCode },
        });
      }
      return { added };
    }

    const name = input.name.trim();
    const duplicate = await tx.applicationDocument.findFirst({ where: { applicationId: application.id, name: { equals: name, mode: "insensitive" } }, select: { id: true } });
    if (duplicate) throw new ApiError("CONFLICT", `"${name}" is already on this checklist.`, 409);
    const created = await tx.applicationDocument.create({
      data: { applicationId: application.id, documentKey: newDocumentKey("other"), name, otherDetails: input.otherDetails.trim() },
      select: { id: true },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "DOCUMENT_OTHER_ADDED",
      entityType: "Client",
      entityId: clientId,
      branchId: client.branchId,
      metadata: { documentId: created.id, document: name, reason: input.otherDetails.trim(), leadCode: lead.leadCode },
    });
    return { added: 1, id: created.id };
  });
}

// ---------------------------------------------------------------------------------------- file

/** A file of a checklist item, for someone who may see that lead's documents. */
export async function getDocumentFile(clientId: string, versionId: string) {
  const access = await requireProfileAccess(clientId, "DOCUMENT_READ");
  const version = await prisma.applicationDocumentVersion.findUnique({
    where: { id: versionId },
    select: {
      document: { select: { applicationId: true, name: true } },
      file: { select: { driver: true, storageKey: true, mimeType: true, sizeBytes: true, sha256: true, originalName: true } },
    },
  });
  const allowed = version && access.visibleLeads.some((lead) => lead.status === "CONVERTED" && lead.originatedApplication?.id === version.document.applicationId);
  if (!version || !allowed) throw new ApiError("NOT_FOUND", "File not found.", 404);
  return version.file;
}
