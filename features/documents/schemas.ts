import { z } from "zod";

import type { ApplicationDocumentStatus, ApplicationType } from "@/prisma/generated/prisma/enums";

const id = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "Invalid id.");
const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));
export const applicationTypeSchema = z.enum(["STUDY", "TOURIST"]);

// ------------------------------------------------------------------ Settings → Documents (Admin)

export const requirementInputSchema = z.object({
  name: z.string().trim().min(2, "Enter the document name.").max(120),
  description: optionalText(300),
  purpose: optionalText(120),
  alertWhenMissing: z.boolean(),
  isActive: z.boolean().default(true),
});

export const createRequirementSchema = requirementInputSchema.extend({ applicationType: applicationTypeSchema });
export const updateRequirementSchema = requirementInputSchema.partial();
export const reorderRequirementsSchema = z.object({ applicationType: applicationTypeSchema, ids: z.array(id).min(1).max(200) });
export const loadStartingListSchema = z.object({ applicationType: applicationTypeSchema });

export type CreateRequirementInput = z.infer<typeof createRequirementSchema>;
export type UpdateRequirementInput = z.infer<typeof updateRequirementSchema>;

export type RequirementItem = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  purpose: string | null;
  applicationType: ApplicationType;
  alertWhenMissing: boolean;
  isActive: boolean;
  sortOrder: number;
  usedBy: number; // applications whose checklist has it
};

export type RequirementList = { items: RequirementItem[]; startingListMissing: Record<ApplicationType, number> };

// ------------------------------------------------------------------ profile → Documents tab

export const uploadDocumentSchema = z.object({ fileId: id });

export const reviewDocumentSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("verify") }),
  z.object({ action: z.literal("reject"), reason: z.string().trim().min(3, "Tell Reception what is wrong with the file.").max(300) }),
  z.object({ action: z.literal("missing"), reason: optionalText(300) }),
  z.object({ action: z.literal("not_required"), reason: z.string().trim().min(3, "Write why it is not needed.").max(300) }),
  z.object({ action: z.literal("reopen") }),
]);

export const addDocumentSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("from_list"), leadId: id }),
  z.object({
    kind: z.literal("other"),
    leadId: id,
    name: z.string().trim().min(2, "Enter the document name.").max(120),
    // Owner's rule: an "Other" document must say what it is and why it is needed.
    otherDetails: z.string().trim().min(5, "Write what this document is and why it is needed.").max(500),
  }),
]);

export type ReviewDocumentInput = z.infer<typeof reviewDocumentSchema>;
export type AddDocumentInput = z.infer<typeof addDocumentSchema>;

export type DocumentVersionItem = {
  id: string;
  versionNo: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string | null;
  uploadedAt: string;
  rejectedAt: string | null;
  rejectedBy: string | null;
  rejectionReason: string | null;
};

export type DocumentItem = {
  id: string;
  name: string;
  description: string | null;
  purpose: string | null;
  isOther: boolean;
  otherDetails: string | null;
  alertWhenMissing: boolean;
  status: ApplicationDocumentStatus;
  statusNote: string | null;
  verifiedAt: string | null;
  verifiedBy: string | null;
  nextReminderAt: string | null;
  versions: DocumentVersionItem[]; // newest first
};

export type DocumentChecklist =
  | { state: "not_converted" }
  | {
      state: "ready";
      applicationType: ApplicationType;
      applicationCode: string;
      items: DocumentItem[];
      canUpload: boolean;
      canVerify: boolean;
      canAdd: boolean;
      fromListAvailable: number; // active list items not on this checklist yet
    };
