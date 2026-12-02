import { z } from "zod";

// Real calendar date check (rejects e.g. 2026-02-31), same as office reports.
const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);

    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, "Enter a valid calendar date");

export const employeeListQuerySchema = z.object({
  // Filter by account created date (office timezone). Both optional.
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),

  page: z.coerce
    .number()
    .int()
    .min(1)
    .default(1),

  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(10),

  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .or(z.literal("")),

  sortBy: z
    .enum([
      "name",
      "employeeCode",
      "department",
      "designation",
      "joiningDate",
      "employmentStatus",
    ])
    .default("name"),

  sortOrder: z
    .enum(["asc", "desc"])
    .default("asc"),
}).superRefine((data, ctx) => {
  if (data.from && data.to && data.from > data.to) {
    ctx.addIssue({
      code: "custom",
      path: ["from"],
      message: "From date cannot be after to date.",
    });
  }
});

export type EmployeeListQuery = z.infer<
  typeof employeeListQuerySchema
>;