import { z } from "zod";

import { INTEGRATION_PROVIDERS, PROVIDER_CONFIG } from "../provider-config";

// A credential is one opaque token/key; cap its size so the encrypted blob stays small.
const credentialsSchema = z.record(z.string().max(100), z.string().trim().min(1).max(4096));

const phoneSchema = z.string().trim().min(3).max(30);

export const createBranchIntegrationSchema = z
  .object({
    branchId: z.string().min(1),
    provider: z.enum(INTEGRATION_PROVIDERS),
    displayName: z.string().trim().min(2).max(100),
    // Required for WhatsApp/IVR, absent for Lead Ads (checked below per provider).
    phoneNumber: phoneSchema.nullable().optional(),
    providerEndpointId: z.string().trim().min(1).max(255),
    providerAccountId: z.string().trim().max(255).nullable().optional(),
    credentials: credentialsSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    const config = PROVIDER_CONFIG[data.provider];

    if (config.phone && !data.phoneNumber) {
      ctx.addIssue({ code: "custom", path: ["phoneNumber"], message: `Enter the ${config.phone.label}.` });
    }
    if (!config.phone && data.phoneNumber) {
      ctx.addIssue({ code: "custom", path: ["phoneNumber"], message: "This provider does not use a phone number." });
    }
    if (config.accountId.required && !data.providerAccountId) {
      ctx.addIssue({ code: "custom", path: ["providerAccountId"], message: `Enter the ${config.accountId.label}.` });
    }

    const issue = credentialKeysIssue(data.provider, data.credentials);
    if (issue) ctx.addIssue({ code: "custom", path: ["credentials"], message: issue });
  });

// Provider and branch cannot change; provider-specific rules are checked in the service
// against the stored provider.
export const updateBranchIntegrationSchema = z
  .object({
    displayName: z.string().trim().min(2).max(100).optional(),
    phoneNumber: phoneSchema.nullable().optional(),
    providerEndpointId: z.string().trim().min(1).max(255).optional(),
    providerAccountId: z.string().trim().max(255).nullable().optional(),
    credentials: credentialsSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

/**
 * Credentials must be exactly the one key the provider uses (e.g. { pageAccessToken }).
 * Rejects extra keys so nothing unexpected is stored encrypted.
 */
export function credentialKeysIssue(
  provider: (typeof INTEGRATION_PROVIDERS)[number],
  credentials: Record<string, string>,
): string | null {
  const expected = PROVIDER_CONFIG[provider].credential.key;
  const keys = Object.keys(credentials);
  return keys.length === 1 && keys[0] === expected ? null : `Provide only the ${PROVIDER_CONFIG[provider].credential.label}.`;
}

export type CreateBranchIntegrationInput = z.infer<typeof createBranchIntegrationSchema>;
export type UpdateBranchIntegrationInput = z.infer<typeof updateBranchIntegrationSchema>;
