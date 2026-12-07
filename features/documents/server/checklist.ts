import "server-only";

import type { Prisma } from "@/prisma/generated/prisma/client";
import type { ApplicationType } from "@/prisma/generated/prisma/enums";
import type { prisma } from "@/lib/prisma";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

/**
 * The checklist of one application = copies of the active list items of its visa type
 * (Settings → Documents). Copies, so renaming or removing a list item never changes a client's
 * history. Created once: on convert, or the first time anyone opens / the reminder job sees a
 * converted application without one. Later list items are added with "Add from list".
 */
export async function ensureChecklist(tx: Tx, applicationId: string): Promise<number> {
  const application = await tx.application.findUnique({
    where: { id: applicationId },
    select: { type: true, _count: { select: { documents: true } } },
  });
  if (!application || application._count.documents > 0) return 0;
  return addMissingListItems(tx, applicationId, application.type);
}

/** Adds the active list items of this visa type that the checklist does not have yet. */
export async function addMissingListItems(tx: Tx, applicationId: string, type: ApplicationType) {
  const [requirements, existing] = await Promise.all([
    tx.documentRequirement.findMany({
      where: { applicationType: type, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, key: true, name: true, description: true, purpose: true },
    }),
    tx.applicationDocument.findMany({ where: { applicationId }, select: { documentKey: true, requirementId: true } }),
  ]);
  const haveKeys = new Set(existing.map((row) => row.documentKey));
  const haveIds = new Set(existing.map((row) => row.requirementId).filter(Boolean));
  const missing = requirements.filter((row) => !haveKeys.has(row.key) && !haveIds.has(row.id));
  if (missing.length === 0) return 0;

  const { count } = await tx.applicationDocument.createMany({
    data: missing.map((row) => ({
      applicationId,
      requirementId: row.id,
      documentKey: row.key,
      name: row.name,
      description: row.description,
      purpose: row.purpose,
    })),
    skipDuplicates: true,
  });
  return count;
}

/** How many active list items this checklist does not have yet ("Add from list (3)"). */
export async function countMissingListItems(tx: Db, applicationId: string, type: ApplicationType) {
  const [requirements, existing] = await Promise.all([
    tx.documentRequirement.findMany({ where: { applicationType: type, isActive: true }, select: { id: true, key: true } }),
    tx.applicationDocument.findMany({ where: { applicationId }, select: { documentKey: true, requirementId: true } }),
  ]);
  const haveKeys = new Set(existing.map((row) => row.documentKey));
  const haveIds = new Set(existing.map((row) => row.requirementId).filter(Boolean));
  return requirements.filter((row) => !haveKeys.has(row.key) && !haveIds.has(row.id)).length;
}
