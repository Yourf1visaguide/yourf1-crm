import "server-only";

import { Prisma } from "@/prisma/generated/prisma/client";

import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { attachStoredFile, deleteStoredFile } from "@/lib/uploads/upload-service";
import { copyBranchSettings, deleteBranchSettings } from "@/lib/settings/settings";

import type { BranchFormValues, BranchStatusInput } from "../schemas/branch-schema";
import { getBranchDeletionImpact } from "../queries/branch-queries";

type Actor = { id: string };

const blank = (value: string) => value.trim() || null;

// Form strings -> DB columns ("" becomes null).
function toBranchData(input: BranchFormValues) {
  return {
    name: input.name,
    branchCode: input.branchCode,
    phone: blank(input.phone),
    email: blank(input.email),
    addressLine1: blank(input.addressLine1),
    addressLine2: blank(input.addressLine2),
    city: blank(input.city),
    state: blank(input.state),
    postalCode: blank(input.postalCode),
    gstin: blank(input.gstin),
    invoicePrefix: blank(input.invoicePrefix),
  };
}

// Friendly 409s before the unique constraints fire (they remain the final guard).
async function assertUniqueFields(
  tx: Prisma.TransactionClient,
  input: BranchFormValues,
  excludeId: string | null,
) {
  const notThis = excludeId ? { id: { not: excludeId } } : {};

  const codeTaken = await tx.branch.findFirst({
    where: { branchCode: input.branchCode, ...notThis },
    select: { id: true },
  });
  if (codeTaken) {
    throw new ApiError("CONFLICT", "Another branch already uses this branch code.", 409);
  }

  if (input.invoicePrefix) {
    const prefixTaken = await tx.branch.findFirst({
      where: { invoicePrefix: input.invoicePrefix, ...notThis },
      select: { id: true },
    });
    if (prefixTaken) {
      throw new ApiError("CONFLICT", "Another branch already uses this invoice prefix.", 409);
    }
  }
}

function rethrowUniqueConflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new ApiError("CONFLICT", "The branch code or invoice prefix is already in use.", 409);
  }
  throw error;
}

export async function createBranch(input: BranchFormValues, actor: Actor, settingsFrom: string | null = null) {
  try {
    return await prisma.$transaction(async (tx) => {
      await assertUniqueFields(tx, input, null);

      const source = settingsFrom ? await tx.branch.findUnique({ where: { id: settingsFrom }, select: { id: true, name: true } }) : null;
      if (settingsFrom && !source) throw new ApiError("BAD_REQUEST", "The branch to copy settings from was not found.", 400);

      if (input.letterheadFileId) {
        await attachStoredFile(tx, {
          fileId: input.letterheadFileId,
          purpose: "BRANCH_LETTERHEAD",
          actorId: actor.id,
        });
      }

      const branch = await tx.branch.create({
        data: { ...toBranchData(input), letterheadFileId: input.letterheadFileId },
        select: { id: true, name: true, branchCode: true },
      });

      // Settings: copy the chosen branch's own values; without a source it follows the company defaults.
      const copiedSettings = source ? await copyBranchSettings(tx, source.id, branch.id, actor.id) : 0;

      await writeAudit(tx, {
        actorId: actor.id,
        action: "BRANCH_CREATED",
        entityType: "Branch",
        entityId: branch.id,
        metadata: {
          name: branch.name,
          branchCode: branch.branchCode,
          settingsFrom: source ? source.name : "Company defaults",
          copiedSettings,
        },
      });

      return branch;
    });
  } catch (error) {
    rethrowUniqueConflict(error);
  }
}

export async function updateBranch(branchId: string, input: BranchFormValues, actor: Actor) {
  let replacedLetterheadId: string | null = null;

  try {
    const branch = await prisma.$transaction(async (tx) => {
      const current = await tx.branch.findUnique({
        where: { id: branchId },
        select: {
          isActive: true,
          letterheadFileId: true,
          name: true,
          branchCode: true,
          phone: true,
          email: true,
          addressLine1: true,
          addressLine2: true,
          city: true,
          state: true,
          postalCode: true,
          gstin: true,
          invoicePrefix: true,
        },
      });

      if (!current) {
        throw new ApiError("NOT_FOUND", "Branch not found.", 404);
      }

      // Inactive = read-only for everyone; reactivate first.
      if (!current.isActive) {
        throw new ApiError("BRANCH_READ_ONLY", "This branch is inactive. Reactivate it before editing.", 403);
      }

      await assertUniqueFields(tx, input, branchId);

      const letterheadChanged = input.letterheadFileId !== current.letterheadFileId;

      if (letterheadChanged && input.letterheadFileId) {
        await attachStoredFile(tx, {
          fileId: input.letterheadFileId,
          purpose: "BRANCH_LETTERHEAD",
          actorId: actor.id,
        });
      }

      const data = toBranchData(input);

      const updated = await tx.branch.update({
        where: { id: branchId },
        data: { ...data, letterheadFileId: input.letterheadFileId },
        select: { id: true, name: true, branchCode: true },
      });

      const changedFields: string[] = (Object.keys(data) as (keyof typeof data)[]).filter(
        (key) => data[key] !== current[key],
      );
      if (letterheadChanged) changedFields.push("letterheadFileId");

      if (changedFields.length > 0) {
        await writeAudit(tx, {
          actorId: actor.id,
          action: "BRANCH_UPDATED",
          entityType: "Branch",
          entityId: branchId,
          metadata: { changedFields },
        });
      }

      replacedLetterheadId = letterheadChanged ? current.letterheadFileId : null;
      return updated;
    });

    // Old letterhead is no longer referenced: remove it after the commit.
    if (replacedLetterheadId) {
      await deleteStoredFile(replacedLetterheadId);
    }

    return branch;
  } catch (error) {
    rethrowUniqueConflict(error);
  }
}

/**
 * Permanently delete a branch, but only when it holds no records.
 * Extra-access grants to it are removed; the letterhead file is deleted after commit.
 */
export async function deleteEmptyBranch(branchId: string, actor: Actor) {
  let letterheadFileId: string | null;

  try {
    letterheadFileId = await prisma.$transaction(async (tx) => {
      const impact = await getBranchDeletionImpact(branchId, tx);

      if (!impact) {
        throw new ApiError("NOT_FOUND", "Branch not found.", 404);
      }

      if (!impact.canDelete) {
        const summary = impact.blockers.map((item) => `${item.label}: ${item.count}`).join(", ");
        throw new ApiError(
          "CONFLICT",
          `Only an empty branch can be deleted. This branch still has ${summary}. Deactivate it instead.`,
          409,
          { blockers: impact.blockers },
        );
      }

      await tx.userBranchAccess.deleteMany({ where: { branchId } });
      await deleteBranchSettings(tx, branchId);
      await tx.branch.delete({ where: { id: branchId } });

      await writeAudit(tx, {
        actorId: actor.id,
        action: "BRANCH_DELETED",
        entityType: "Branch",
        entityId: branchId,
        metadata: {
          name: impact.name,
          branchCode: impact.branchCode,
          removedAccessGrants: impact.extraAccessGrants,
        },
      });

      return impact.letterheadFileId;
    });
  } catch (error) {
    // A record was added between the check and the delete: Restrict FK refused it.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      throw new ApiError(
        "CONFLICT",
        "Records were just added to this branch, so it can no longer be deleted.",
        409,
      );
    }
    throw error;
  }

  if (letterheadFileId) {
    await deleteStoredFile(letterheadFileId);
  }

  return { id: branchId };
}

/** Activate, or deactivate with a reason. Idempotent. */
export async function setBranchStatus(branchId: string, input: BranchStatusInput, actor: Actor) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.branch.findUnique({
      where: { id: branchId },
      select: { isActive: true },
    });

    if (!current) {
      throw new ApiError("NOT_FOUND", "Branch not found.", 404);
    }

    if (current.isActive === input.active) {
      return { id: branchId, isActive: current.isActive };
    }

    const branch = await tx.branch.update({
      where: { id: branchId },
      data: input.active
        ? { isActive: true, deactivatedAt: null, deactivatedById: null, deactivationReason: null }
        : {
            isActive: false,
            deactivatedAt: new Date(),
            deactivatedById: actor.id,
            deactivationReason: input.reason,
          },
      select: { id: true, isActive: true },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      action: input.active ? "BRANCH_ACTIVATED" : "BRANCH_DEACTIVATED",
      entityType: "Branch",
      entityId: branchId,
      metadata: input.active ? {} : { reason: input.reason },
    });

    return branch;
  });
}
