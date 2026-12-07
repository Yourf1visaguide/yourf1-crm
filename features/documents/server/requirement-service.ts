import "server-only";

import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { requirePermission } from "@/lib/auth/require-permission";
import { prisma } from "@/lib/prisma";
import type { ApplicationType } from "@/prisma/generated/prisma/enums";

import { STARTING_DOCUMENTS, newDocumentKey } from "../document-config";
import type { CreateRequirementInput, RequirementList, UpdateRequirementInput } from "../schemas";

/**
 * Settings → Documents (Admin, SETTINGS_MANAGE): the document list per visa type. Changes apply to
 * checklists created from now on; existing checklists keep their copies. "Alert when missing" is
 * read live, so switching it applies to existing checklists too.
 */

const blank = (value: string | undefined | null) => (value?.trim() ? value.trim() : null);
const TYPE_LABEL: Record<ApplicationType, string> = { STUDY: "Study abroad", TOURIST: "Tourist visa" };

export async function listRequirements(): Promise<RequirementList> {
  await requirePermission("SETTINGS_MANAGE");
  const rows = await prisma.documentRequirement.findMany({
    orderBy: [{ applicationType: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      key: true,
      name: true,
      description: true,
      purpose: true,
      applicationType: true,
      alertWhenMissing: true,
      isActive: true,
      sortOrder: true,
      _count: { select: { applicationDocuments: true } },
    },
  });
  const keys = new Set(rows.map((row) => row.key));
  const missing = (type: ApplicationType) => STARTING_DOCUMENTS[type].filter((item) => !keys.has(item.key)).length;
  return {
    items: rows.map(({ _count, ...row }) => ({ ...row, usedBy: _count.applicationDocuments })),
    startingListMissing: { STUDY: missing("STUDY"), TOURIST: missing("TOURIST") },
  };
}

async function nextSortOrder(type: ApplicationType) {
  const last = await prisma.documentRequirement.findFirst({ where: { applicationType: type }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  return (last?.sortOrder ?? 0) + 10;
}

export async function createRequirement(input: CreateRequirementInput) {
  const actor = await requirePermission("SETTINGS_MANAGE");
  const sortOrder = await nextSortOrder(input.applicationType);
  return prisma.$transaction(async (tx) => {
    const created = await tx.documentRequirement.create({
      data: {
        key: newDocumentKey(input.applicationType.toLowerCase()),
        name: input.name.trim(),
        description: blank(input.description),
        purpose: blank(input.purpose),
        applicationType: input.applicationType,
        alertWhenMissing: input.alertWhenMissing,
        isActive: input.isActive,
        sortOrder,
      },
      select: { id: true, name: true },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "DOCUMENT_LIST_ITEM_ADDED",
      entityType: "DocumentRequirement",
      entityId: created.id,
      metadata: { name: created.name, visaType: TYPE_LABEL[input.applicationType], alertWhenMissing: input.alertWhenMissing },
    });
    return created;
  });
}

export async function updateRequirement(id: string, input: UpdateRequirementInput) {
  const actor = await requirePermission("SETTINGS_MANAGE");
  const before = await prisma.documentRequirement.findUnique({
    where: { id },
    select: { name: true, description: true, purpose: true, alertWhenMissing: true, isActive: true, applicationType: true },
  });
  if (!before) throw new ApiError("NOT_FOUND", "Document not found.", 404);

  const data = {
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.description !== undefined ? { description: blank(input.description) } : {}),
    ...(input.purpose !== undefined ? { purpose: blank(input.purpose) } : {}),
    ...(input.alertWhenMissing !== undefined ? { alertWhenMissing: input.alertWhenMissing } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  };
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const [key, value] of Object.entries(data)) {
    const old = before[key as keyof typeof before];
    if (old !== value) changes[key] = { from: old, to: value };
  }
  if (Object.keys(changes).length === 0) return { id };

  await prisma.$transaction(async (tx) => {
    await tx.documentRequirement.update({ where: { id }, data });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "DOCUMENT_LIST_ITEM_UPDATED",
      entityType: "DocumentRequirement",
      entityId: id,
      metadata: { name: data.name ?? before.name, visaType: TYPE_LABEL[before.applicationType], changes },
    });
  });
  return { id };
}

/**
 * Removes a list item. Checklists that already have it keep their copy (with its files); it is just
 * no longer added to new applications or chased.
 */
export async function deleteRequirement(id: string) {
  const actor = await requirePermission("SETTINGS_MANAGE");
  const row = await prisma.documentRequirement.findUnique({ where: { id }, select: { name: true, applicationType: true } });
  if (!row) throw new ApiError("NOT_FOUND", "Document not found.", 404);
  await prisma.$transaction(async (tx) => {
    await tx.documentRequirement.delete({ where: { id } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "DOCUMENT_LIST_ITEM_DELETED",
      entityType: "DocumentRequirement",
      entityId: id,
      metadata: { name: row.name, visaType: TYPE_LABEL[row.applicationType] },
    });
  });
  return { id };
}

/** New order of one visa type's list (ids top to bottom). */
export async function reorderRequirements(type: ApplicationType, ids: string[]) {
  const actor = await requirePermission("SETTINGS_MANAGE");
  const rows = await prisma.documentRequirement.findMany({ where: { applicationType: type }, select: { id: true } });
  const known = new Set(rows.map((row) => row.id));
  if (ids.length !== known.size || new Set(ids).size !== ids.length || !ids.every((id) => known.has(id))) {
    throw new ApiError("CONFLICT", "The list changed meanwhile. Reload the page and try again.", 409);
  }
  await prisma.$transaction(async (tx) => {
    for (const [index, id] of ids.entries()) {
      await tx.documentRequirement.update({ where: { id }, data: { sortOrder: (index + 1) * 10 } });
    }
    await writeAudit(tx, { actorId: actor.id, action: "DOCUMENT_LIST_REORDERED", entityType: "DocumentRequirement", entityId: type, metadata: { visaType: TYPE_LABEL[type] } });
  });
  return { ok: true };
}

/** Adds the starting list items that are not in the list yet (never duplicates, never overwrites). */
export async function loadStartingList(type: ApplicationType) {
  const actor = await requirePermission("SETTINGS_MANAGE");
  const existing = await prisma.documentRequirement.findMany({ select: { key: true } });
  const keys = new Set(existing.map((row) => row.key));
  const missing = STARTING_DOCUMENTS[type].filter((item) => !keys.has(item.key));
  if (missing.length === 0) return { added: 0 };

  let sortOrder = await nextSortOrder(type);
  const added = await prisma.$transaction(async (tx) => {
    const { count } = await tx.documentRequirement.createMany({
      data: missing.map((item) => {
        const row = {
          key: item.key,
          name: item.name,
          description: item.description ?? null,
          purpose: item.purpose ?? null,
          applicationType: type,
          alertWhenMissing: item.alertWhenMissing,
          sortOrder,
        };
        sortOrder += 10;
        return row;
      }),
      skipDuplicates: true,
    });
    await writeAudit(tx, { actorId: actor.id, action: "DOCUMENT_LIST_LOADED", entityType: "DocumentRequirement", entityId: type, metadata: { visaType: TYPE_LABEL[type], added: count } });
    return count;
  });
  return { added };
}
