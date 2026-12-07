import "server-only";

import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { hasPermission } from "@/lib/auth/branch-access";
import type { Permission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { CURRENT_KEY_VERSION, credentialVaultReady, decryptSecret, encryptSecret } from "@/lib/security/credential-vault";
import { rateLimit } from "@/features/integrations/core/rate-limit";

import type { CreateCredentialInput, CredentialList, RevealedCredential, UpdateCredentialInput } from "../credential-schemas";
import { assertProfileWritable, requireProfileAccess } from "./profile-access";

/**
 * Credentials vault: client accounts (student e-mail, university portal, VFS, DS-160…) per
 * application. Filing + Admin only (CREDENTIAL_READ to see/reveal, CREDENTIAL_MANAGE to change).
 * Passwords are decrypted only on "Reveal" (audited, rate-limited) and never appear in lists,
 * the audit log or notifications.
 */

// Reveals per person: enough for normal work, stops someone copying the whole vault.
const REVEAL_LIMIT = 40;
const REVEAL_WINDOW_MS = 10 * 60_000;

function vaultReadyOrFail() {
  if (!credentialVaultReady()) {
    throw new ApiError("BAD_REQUEST", "The credentials vault is not set up yet (missing encryption key). Ask the administrator.", 503);
  }
}

/** The selected lead (must be one this person may see) and its application. */
async function vaultContext(clientId: string, leadId: string, permission: Permission) {
  const access = await requireProfileAccess(clientId, permission);
  const lead = access.visibleLeads.find((item) => item.id === leadId);
  if (!lead) throw new ApiError("NOT_FOUND", "Lead not found.", 404);
  if (!lead.originatedApplication) {
    throw new ApiError("BAD_REQUEST", "This lead has no application yet. Credentials can be added once it is converted.", 400);
  }
  return { ...access, lead, application: lead.originatedApplication };
}

/** A credential that belongs to one of the leads this person may see on this client. */
async function credentialContext(clientId: string, credentialId: string, permission: Permission) {
  const access = await requireProfileAccess(clientId, permission);
  const credential = await prisma.applicationCredential.findUnique({
    where: { id: credentialId },
    select: { id: true, applicationId: true, type: true, label: true, usernameEncrypted: true, valueEncrypted: true, notesEncrypted: true },
  });
  const lead = credential && access.visibleLeads.find((item) => item.originatedApplication?.id === credential.applicationId);
  if (!credential || !lead) throw new ApiError("NOT_FOUND", "Credential not found.", 404);
  return { ...access, lead, credential };
}

const blank = (value: string | undefined | null) => (value?.trim() ? value.trim() : null);

export async function listCredentials(clientId: string, leadId: string): Promise<CredentialList> {
  const { actor, application } = await vaultContext(clientId, leadId, "CREDENTIAL_READ");
  const rows = await prisma.applicationCredential.findMany({
    where: { applicationId: application.id },
    orderBy: [{ type: "asc" }, { createdAt: "asc" }],
    select: { id: true, type: true, label: true, url: true, usernameEncrypted: true, notesEncrypted: true, updatedAt: true, updatedBy: { select: { name: true } } },
  });
  return {
    applicationType: application.type,
    vaultReady: credentialVaultReady(),
    canManage: hasPermission(actor.roles, "CREDENTIAL_MANAGE"),
    items: rows.map((row) => ({
      id: row.id,
      type: row.type,
      label: row.label,
      url: row.url,
      hasUsername: Boolean(row.usernameEncrypted),
      hasNotes: Boolean(row.notesEncrypted),
      updatedAt: row.updatedAt.toISOString(),
      updatedBy: row.updatedBy?.name ?? null,
    })),
  };
}

export async function createCredential(clientId: string, input: CreateCredentialInput) {
  vaultReadyOrFail();
  const { actor, client, lead, application } = await vaultContext(clientId, input.leadId, "CREDENTIAL_MANAGE");
  assertProfileWritable(client);
  const username = blank(input.username);
  const notes = blank(input.notes);

  return prisma.$transaction(async (tx) => {
    const created = await tx.applicationCredential.create({
      data: {
        applicationId: application.id,
        type: input.type,
        label: input.label.trim(),
        url: blank(input.url),
        usernameEncrypted: username ? encryptSecret(username, application.id) : null,
        valueEncrypted: encryptSecret(input.password, application.id),
        notesEncrypted: notes ? encryptSecret(notes, application.id) : null,
        keyVersion: CURRENT_KEY_VERSION,
        createdById: actor.id,
        updatedById: actor.id,
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "CREDENTIAL_CREATED",
      entityType: "Client",
      entityId: clientId,
      branchId: client.branchId,
      metadata: { credentialId: created.id, kind: input.type, label: input.label.trim() || null, leadCode: lead.leadCode },
    });
    return created;
  });
}

export async function updateCredential(clientId: string, credentialId: string, input: UpdateCredentialInput) {
  vaultReadyOrFail();
  const { actor, client, lead, credential } = await credentialContext(clientId, credentialId, "CREDENTIAL_MANAGE");
  assertProfileWritable(client);
  // Secrets are never sent to the edit form, so a blank field means "keep what is saved".
  const username = blank(input.username);
  const notes = blank(input.notes);
  const password = input.password ? input.password : null;

  await prisma.$transaction(async (tx) => {
    await tx.applicationCredential.update({
      where: { id: credential.id },
      data: {
        type: input.type,
        label: input.label.trim(),
        url: blank(input.url),
        ...(username ? { usernameEncrypted: encryptSecret(username, credential.applicationId) } : {}),
        ...(notes ? { notesEncrypted: encryptSecret(notes, credential.applicationId) } : {}),
        ...(password ? { valueEncrypted: encryptSecret(password, credential.applicationId), keyVersion: CURRENT_KEY_VERSION } : {}),
        updatedById: actor.id,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "CREDENTIAL_UPDATED",
      entityType: "Client",
      entityId: clientId,
      branchId: client.branchId,
      // Which parts changed, never their values.
      metadata: {
        credentialId: credential.id,
        kind: input.type,
        label: input.label.trim() || null,
        leadCode: lead.leadCode,
        passwordChanged: Boolean(password),
        usernameChanged: Boolean(username),
        notesChanged: Boolean(notes),
      },
    });
  });
  return { id: credential.id };
}

export async function deleteCredential(clientId: string, credentialId: string) {
  const { actor, client, lead, credential } = await credentialContext(clientId, credentialId, "CREDENTIAL_MANAGE");
  assertProfileWritable(client);
  await prisma.$transaction(async (tx) => {
    await tx.applicationCredential.delete({ where: { id: credential.id } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "CREDENTIAL_DELETED",
      entityType: "Client",
      entityId: clientId,
      branchId: client.branchId,
      metadata: { credentialId: credential.id, kind: credential.type, label: credential.label || null, leadCode: lead.leadCode },
    });
  });
  return { id: credential.id };
}

/** Decrypts one credential for the person who pressed "Reveal". Every reveal is audited. */
export async function revealCredential(clientId: string, credentialId: string): Promise<RevealedCredential> {
  vaultReadyOrFail();
  const { actor, client, lead, credential } = await credentialContext(clientId, credentialId, "CREDENTIAL_READ");
  if (!rateLimit(`credential-reveal:${actor.id}`, REVEAL_LIMIT, REVEAL_WINDOW_MS)) {
    throw new ApiError("RATE_LIMITED", "Too many credentials revealed in a short time. Please wait a few minutes.", 429);
  }

  let revealed: RevealedCredential;
  try {
    revealed = {
      username: credential.usernameEncrypted ? decryptSecret(credential.usernameEncrypted, credential.applicationId) : null,
      password: decryptSecret(credential.valueEncrypted, credential.applicationId),
      notes: credential.notesEncrypted ? decryptSecret(credential.notesEncrypted, credential.applicationId) : null,
    };
  } catch {
    // Wrong key or damaged value: never show garbage, never leak details.
    throw new ApiError("INTERNAL_SERVER_ERROR", "This credential could not be decrypted. Ask the administrator to check the vault key.", 500);
  }

  await writeAudit(prisma, {
    actorId: actor.id,
    action: "CREDENTIAL_REVEALED",
    entityType: "Client",
    entityId: clientId,
    branchId: client.branchId,
    metadata: { credentialId: credential.id, kind: credential.type, label: credential.label || null, leadCode: lead.leadCode },
  });
  return revealed;
}
