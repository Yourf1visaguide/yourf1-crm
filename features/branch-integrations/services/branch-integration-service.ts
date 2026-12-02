import "server-only";

import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/audit";
import { ApiError } from "@/lib/api-error";
import type { Prisma } from "@/prisma/generated/prisma/client";
import {
  encryptIntegrationCredentials,
  decryptIntegrationCredentials,
} from "@/lib/security/integration-encryption";
import {
  credentialKeysIssue,
  type CreateBranchIntegrationInput,
  type UpdateBranchIntegrationInput,
} from "../schemas/branch-integration-schema";
import { PROVIDER_CONFIG } from "../provider-config";

function isPrismaUniqueError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

function handleDatabaseError(error: unknown): never {
  if (isPrismaUniqueError(error)) {
    throw new ApiError(
      "CONFLICT",
      "This provider application or phone number is already configured.",
      409,
    );
  }

  throw error;
}

/**
 * Return only safe configuration metadata.
 * Never return encrypted or decrypted credentials.
 */
function toSafeEndpoint(endpoint: {
  id: string;
  branchId: string;
  provider: string;
  displayName: string;
  // NULL for Lead Ads endpoints (identified by Form ID).
  phoneNumber: string | null;
  providerEndpointId: string;
  providerAccountId: string | null;
  credentialsEncrypted: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: endpoint.id,
    branchId: endpoint.branchId,
    provider: endpoint.provider,
    displayName: endpoint.displayName,
    phoneNumber: endpoint.phoneNumber,
    providerEndpointId: endpoint.providerEndpointId,
    providerAccountId: endpoint.providerAccountId,
    hasCredentials: Boolean(endpoint.credentialsEncrypted),
    isActive: endpoint.isActive,
    createdAt: endpoint.createdAt,
    updatedAt: endpoint.updatedAt,
  };
}

export async function listBranchIntegrations(branchId: string) {
  const endpoints =
    await prisma.branchIntegrationEndpoint.findMany({
      where: { branchId },
      orderBy: [
        { provider: "asc" },
        { createdAt: "asc" },
      ],
    });

  return endpoints.map(toSafeEndpoint);
}

// Audit entries never contain credential values, only whether they changed.
function integrationAudit(
  tx: Prisma.TransactionClient,
  actorId: string,
  action: "INTEGRATION_CREATED" | "INTEGRATION_UPDATED" | "INTEGRATION_DELETED",
  endpoint: { id: string; branchId: string; provider: string; displayName: string },
  extra: Prisma.InputJsonObject = {},
) {
  return writeAudit(tx, {
    actorId,
    action,
    entityType: "BranchIntegrationEndpoint",
    entityId: endpoint.id,
    branchId: endpoint.branchId,
    metadata: { provider: endpoint.provider, displayName: endpoint.displayName, ...extra },
  });
}

export async function createBranchIntegration(
  input: CreateBranchIntegrationInput,
  actorId: string,
) {
  try {
    const credentialsEncrypted =
      encryptIntegrationCredentials(input.credentials);

    const endpoint = await prisma.$transaction(async (tx) => {
      const created = await tx.branchIntegrationEndpoint.create({
        data: {
          branchId: input.branchId,
          provider: input.provider,
          displayName: input.displayName,
          // Lead Ads have no business phone (identified by Form ID).
          phoneNumber: PROVIDER_CONFIG[input.provider].phone ? input.phoneNumber ?? null : null,
          providerEndpointId: input.providerEndpointId,
          providerAccountId: input.providerAccountId ?? null,
          credentialsEncrypted,
        },
      });

      await integrationAudit(tx, actorId, "INTEGRATION_CREATED", created, {
        providerEndpointId: created.providerEndpointId,
      });

      return created;
    });

    return toSafeEndpoint(endpoint);
  } catch (error) {
    handleDatabaseError(error);
  }
}

export async function updateBranchIntegration(
  id: string,
  input: UpdateBranchIntegrationInput,
  actorId: string,
) {
  try {
    const existing =
      await prisma.branchIntegrationEndpoint.findUnique({
        where: { id },
      });

    if (!existing) {
      throw new ApiError(
        "NOT_FOUND",
        "Integration configuration was not found.",
        404,
      );
    }

    // Provider-specific rules, checked against the stored (unchangeable) provider.
    const config = PROVIDER_CONFIG[existing.provider];
    const nextPhone = input.phoneNumber !== undefined ? input.phoneNumber : existing.phoneNumber;
    const nextAccountId = input.providerAccountId !== undefined ? input.providerAccountId : existing.providerAccountId;

    if (config.phone && !nextPhone) {
      throw new ApiError("BAD_REQUEST", `Enter the ${config.phone.label}.`, 400);
    }
    if (!config.phone && input.phoneNumber) {
      throw new ApiError("BAD_REQUEST", "This provider does not use a phone number.", 400);
    }
    if (config.accountId.required && !nextAccountId) {
      throw new ApiError("BAD_REQUEST", `Enter the ${config.accountId.label}.`, 400);
    }
    const credentialIssue = input.credentials ? credentialKeysIssue(existing.provider, input.credentials) : null;
    if (credentialIssue) {
      throw new ApiError("BAD_REQUEST", credentialIssue, 400);
    }

    const changedFields = (Object.keys(input) as (keyof UpdateBranchIntegrationInput)[]).filter(
      (key) => key !== "credentials" && input[key] !== undefined && input[key] !== existing[key],
    );

    const endpoint = await prisma.$transaction(async (tx) => {
      const updated = await tx.branchIntegrationEndpoint.update({
        where: { id },
        data: {
          ...(input.displayName !== undefined && {
            displayName: input.displayName,
          }),

          ...(input.phoneNumber !== undefined && {
            phoneNumber: input.phoneNumber,
          }),

          ...(input.providerEndpointId !== undefined && {
            providerEndpointId: input.providerEndpointId,
          }),

          ...(input.providerAccountId !== undefined && {
            providerAccountId: input.providerAccountId,
          }),

          ...(input.credentials !== undefined && {
            credentialsEncrypted:
              encryptIntegrationCredentials(input.credentials),
          }),

          ...(input.isActive !== undefined && {
            isActive: input.isActive,
          }),
        },
      });

      await integrationAudit(tx, actorId, "INTEGRATION_UPDATED", updated, {
        changedFields,
        credentialsRotated: Boolean(input.credentials),
      });

      return updated;
    });

    return toSafeEndpoint(endpoint);
  } catch (error) {
    handleDatabaseError(error);
  }
}

export async function deleteBranchIntegration(id: string, actorId: string) {
  const existing =
    await prisma.branchIntegrationEndpoint.findUnique({
      where: { id },
      select: { id: true, branchId: true, provider: true, displayName: true, providerEndpointId: true },
    });

  if (!existing) {
    throw new ApiError(
      "NOT_FOUND",
      "Integration configuration was not found.",
      404,
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.branchIntegrationEndpoint.delete({
      where: { id },
    });

    await integrationAudit(tx, actorId, "INTEGRATION_DELETED", existing, {
      providerEndpointId: existing.providerEndpointId,
    });
  });

  return { id };
}

/**
 * Internal server-only helper for provider adapters.
 * Never call this from a route that returns data to the browser.
 */
export async function getDecryptedIntegrationCredentials(
  id: string,
) {
  const endpoint =
    await prisma.branchIntegrationEndpoint.findUnique({
      where: { id },
    });

  if (!endpoint) {
    throw new ApiError(
      "NOT_FOUND",
      "Integration configuration was not found.",
      404,
    );
  }

  return {
    endpoint: toSafeEndpoint(endpoint),
    credentials: decryptIntegrationCredentials(
      endpoint.credentialsEncrypted,
    ),
  };
}