import { z } from "zod";

export const notificationListQuerySchema = z.object({
  state: z.enum(["all", "unread", "read", "archived"]).default("all"),
  category: z.enum(["LEADS", "APPLICATIONS", "FINANCE", "TASKS", "SYSTEM"]).optional(),
  search: z.string().trim().max(100).optional(),
  // Only HIGH / URGENT unread (the "Priority" section).
  priorityOnly: z.enum(["true", "false"]).optional(),
  cursor: z.string().min(1).max(50).optional(),
  limit: z.coerce.number().int().min(5).max(50).default(20),
});

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;

// One body for every bulk / single action. `ids` = selected rows; `all` = every non-archived one.
// No delete: notifications are archived (kept as a record), never removed by a person.
export const notificationActionSchema = z
  .object({
    action: z.enum(["read", "unread", "archive", "unarchive", "clear"]),
    ids: z.array(z.string().min(1).max(50)).max(200).optional(),
    all: z.literal(true).optional(),
  })
  .strict()
  .refine((body) => Boolean(body.ids?.length) !== Boolean(body.all), "Give either ids or all.");

export type NotificationAction = z.infer<typeof notificationActionSchema>;
