import { z } from "zod";

import { gstStateCodeFor } from "../constants/indian-states";

// Shared by the branch form (client) and the branch API (server).
// Optional text fields are "" when empty; the service stores them as null.

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** GSTIN check digit (15th character), standard mod-36 algorithm. Catches typos. */
export function hasValidGstinChecksum(gstin: string): boolean {
  let sum = 0;
  for (let index = 0; index < 14; index += 1) {
    const product = GSTIN_CHARS.indexOf(gstin[index]) * (index % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36] === gstin[14];
}

/** Indian financial year label, e.g. "26-27" for Apr 2026 – Mar 2027. */
export function financialYearLabel(date = new Date()): string {
  const startYear = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  return `${String(startYear % 100).padStart(2, "0")}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

const optional = (max: number, label: string) =>
  z.string().trim().max(max, `${label} must be ${max} characters or fewer`);

export const branchFormSchema = z
  .object({
    name: z.string().trim().min(2, "Branch name is required").max(100, "Branch name is too long"),
    branchCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{2,20}$/, "Use 2–20 letters, numbers or hyphens"),

    phone: z
      .string()
      .trim()
      .refine((value) => value === "" || /^\+?[0-9][0-9 -]{6,18}$/.test(value), "Enter a valid phone number"),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .refine((value) => value === "" || z.email().safeParse(value).success, "Enter a valid email address"),

    addressLine1: optional(200, "Address line 1"),
    addressLine2: optional(200, "Address line 2"),
    city: optional(100, "City"),
    state: optional(100, "State"),
    postalCode: z
      .string()
      .trim()
      .refine((value) => value === "" || /^[1-9][0-9]{5}$/.test(value), "Enter a valid 6-digit PIN code"),

    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .refine((value) => value === "" || GSTIN_PATTERN.test(value), "Enter a valid 15-character GSTIN"),
    // Invoice numbers look like PREFIX/26-27/00001; a GST invoice number may be at most 16 characters.
    invoicePrefix: z
      .string()
      .trim()
      .toUpperCase()
      .refine((value) => value === "" || /^[A-Z0-9]{2,4}$/.test(value), "Use 2–4 letters or numbers"),

    letterheadFileId: z.string().trim().min(1).nullable(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.gstin || !GSTIN_PATTERN.test(data.gstin)) return;

    if (!hasValidGstinChecksum(data.gstin)) {
      ctx.addIssue({ code: "custom", path: ["gstin"], message: "This GSTIN's check digit is wrong. Please re-check the number." });
      return;
    }

    if (!data.state) {
      ctx.addIssue({ code: "custom", path: ["state"], message: "Select the state so the GSTIN can be verified" });
      return;
    }

    const stateCode = gstStateCodeFor(data.state);
    if (stateCode && data.gstin.slice(0, 2) !== stateCode) {
      ctx.addIssue({
        code: "custom",
        path: ["gstin"],
        message: `A GSTIN for ${data.state} must start with ${stateCode}`,
      });
    }
  });

export type BranchFormValues = z.infer<typeof branchFormSchema>;

/** New branch: null = follow the company defaults; a branch id = copy that branch's own settings. */
export const branchSettingsSourceSchema = z.string().min(1).max(64).nullable();

export const branchStatusSchema = z
  .discriminatedUnion("active", [
    z.object({ active: z.literal(true) }).strict(),
    z
      .object({
        active: z.literal(false),
        reason: z.string().trim().min(5, "Give a short reason (at least 5 characters)").max(500, "Reason is too long"),
      })
      .strict(),
  ]);

export type BranchStatusInput = z.infer<typeof branchStatusSchema>;

export const EMPTY_BRANCH_FORM: BranchFormValues = {
  name: "",
  branchCode: "",
  phone: "",
  email: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  postalCode: "",
  gstin: "",
  invoicePrefix: "",
  letterheadFileId: null,
};
