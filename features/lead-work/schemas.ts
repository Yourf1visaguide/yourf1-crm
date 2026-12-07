import { z } from "zod";

import { ApplicationStatus, ApplicationType } from "@/prisma/generated/prisma/enums";

import { CALL_OUTCOMES, REJECTION_REASONS } from "./views";

export const leadWorkListQuerySchema = z.object({
  tab: z.string().trim().max(40).default("all"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(200).optional().or(z.literal("")),
  sortBy: z.enum(["clientName", "status", "source", "createdAt"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type LeadWorkListQuery = z.infer<typeof leadWorkListQuerySchema>;

const note = z.string().trim().max(1000).optional().or(z.literal(""));
const callOutcome = z.enum(CALL_OUTCOMES.map((outcome) => outcome.value) as [string, ...string[]]);
const rejectionReason = z.enum(REJECTION_REASONS.map((reason) => reason.value) as [string, ...string[]]);
// Visit time from the browser (ISO with offset).
const visitTime = z.iso.datetime({ offset: true });

// Clearing a due alert: which alert, and the screenshot of the phone's call log (required on screen,
// optional here so a phone-log integration can replace it later).
const id = z.string().min(1).max(64);
const alertProof = { taskId: id.optional(), proofFileId: id.optional() };

/** Every action on a lead goes through one endpoint; the server checks who may do which. */
export const leadActionSchema = z.discriminatedUnion("type", [
  // callbackAt: required for "Call back later", optional "try again at" for "Not picked".
  z
    .object({ type: z.literal("log_call"), outcome: callOutcome, note, callbackAt: visitTime.optional(), ...alertProof })
    .refine((value) => value.outcome !== "CALLBACK_REQUESTED" || Boolean(value.callbackAt), {
      message: "Pick when to call back.",
      path: ["callbackAt"],
    }),
  z.object({ type: z.literal("schedule_visit"), promisedAt: visitTime, note, ...alertProof }),
  z.object({
    type: z.literal("update_visit"),
    visitId: z.string().min(1).max(64),
    change: z.enum(["confirm", "not_confirmed", "missed", "cancel"]),
    note,
    ...alertProof,
  }),
  z.object({
    type: z.literal("assign"),
    assignmentType: z.enum(["TELECALLING", "COUNSELLING"]),
    assignedToId: z.string().min(1).max(64),
    note,
  }),
  z.object({ type: z.literal("counselling_status"), status: z.enum(["COUNSELLING", "COLD"]), note }),
  z.object({ type: z.literal("reject"), reason: rejectionReason, note }),
  // applicationType: only needed when the lead has no application yet (e.g. WhatsApp / IVR leads).
  z.object({ type: z.literal("convert"), applicationType: z.enum(ApplicationType).optional(), note }),
  z.object({
    type: z.literal("application_status"),
    status: z.enum(ApplicationStatus),
    applicationType: z.enum(ApplicationType).optional(),
    note,
  }),
]);

export type LeadActionInput = z.infer<typeof leadActionSchema>;
