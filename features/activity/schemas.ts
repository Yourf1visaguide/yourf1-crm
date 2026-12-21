import { z } from "zod";

import { ACTIVITY_GROUP_LABEL, type ActivityGroup, type ActivityLabels } from "./describe";

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

// Branch comes from the x-branch-id header (header branch selector), checked on the server.
const filters = {
  from: dateOnly,
  to: dateOnly,
  actorId: z.string().trim().max(64).optional().or(z.literal("")),
  // Every type the page offers (one list, so a new type can't be refused here).
  group: z.enum(Object.keys(ACTIVITY_GROUP_LABEL) as [ActivityGroup, ...ActivityGroup[]]).optional(),
  severity: z.enum(["sensitive", "failed"]).optional(),
};
const validRange = (data: { from: string; to: string }) => data.from <= data.to;
const rangeError = { message: "From date cannot be after to date.", path: ["from"] };

export const activityQuerySchema = z
  .object({
    ...filters,
    // Opaque cursor from the previous page ("<ISO time>_<id>").
    cursor: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .refine(validRange, rangeError);

export const activitySummaryQuerySchema = z.object(filters).refine(validRange, rangeError);

export type ActivityQuery = z.infer<typeof activityQuerySchema>;
export type ActivitySummaryQuery = z.infer<typeof activitySummaryQuerySchema>;

export type ActivityActor = { id: string; name: string; email: string; username: string | null; roles: string[] };

export type ActivityItem = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: unknown;
  createdAt: string;
  actor: ActivityActor | null;
  // Readable name of the record (lead code, employee, branch, client...), when known.
  target: string | null;
  // Branch the change belongs to (null = organisation-wide or not recorded).
  branchName: string | null;
};

export type ActivityResponse = {
  items: ActivityItem[];
  nextCursor: string | null;
  // Names for ids found in the metadata of this page (people, branches).
  labels: ActivityLabels;
};

export type ActivitySummary = {
  events: number;
  // Same length of time just before the selected dates (for the trend).
  previousEvents: number;
  people: number;
  sensitive: number;
  failed: number;
};
