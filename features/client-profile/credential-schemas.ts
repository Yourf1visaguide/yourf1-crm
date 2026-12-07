import { z } from "zod";

import { ApplicationCredentialType } from "@/prisma/generated/prisma/enums";

/** Credentials vault inputs (client + server). Secrets are plain text only on their way in. */

const id = z.string().min(1).max(64);
const optional = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));
const webAddress = z
  .string()
  .trim()
  .max(500)
  .refine((value) => value === "" || /^https?:\/\/[^\s]+$/i.test(value), "Enter a full link starting with https://")
  .optional();

const base = {
  type: z.enum(ApplicationCredentialType),
  // For "Other" this is the account's name; otherwise an optional extra label (e.g. university name).
  label: z.string().trim().max(120).default(""),
  url: webAddress,
  username: optional(200),
  notes: optional(2000),
};

const otherNeedsName = (value: { type: string; label?: string }, ctx: z.RefinementCtx) => {
  if (value.type === "OTHER" && !value.label?.trim()) ctx.addIssue({ code: "custom", path: ["label"], message: "Give this account a name." });
};

export const createCredentialSchema = z
  .object({ leadId: id, ...base, password: z.string().min(1, "Enter the password.").max(500) })
  .strict()
  .superRefine(otherNeedsName);

// Editing: a blank password keeps the saved one.
export const updateCredentialSchema = z
  .object({ ...base, password: z.string().max(500).optional().or(z.literal("")) })
  .strict()
  .superRefine(otherNeedsName);

export type CreateCredentialInput = z.infer<typeof createCredentialSchema>;
export type UpdateCredentialInput = z.infer<typeof updateCredentialSchema>;

/** What the list shows: never a secret. */
export type CredentialListItem = {
  id: string;
  type: ApplicationCredentialType;
  label: string;
  url: string | null;
  hasUsername: boolean;
  hasNotes: boolean;
  updatedAt: string;
  updatedBy: string | null;
};

export type CredentialList = {
  applicationType: string | null;
  // false = CREDENTIALS_ENCRYPTION_KEY missing on the server (nothing can be saved or shown).
  vaultReady: boolean;
  canManage: boolean;
  items: CredentialListItem[];
};

export type RevealedCredential = { username: string | null; password: string; notes: string | null };
