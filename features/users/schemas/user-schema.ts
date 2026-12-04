import { z } from "zod";
import {
  DEPARTMENT,
  ROLES,
  EmploymentStatus,
} from "@/prisma/generated/prisma/enums";
import { isPersonName, PERSON_NAME_MESSAGE, personName } from "@/lib/validation/text";

export const userAccountSchema = z.object({
  email: z.string().trim().email("Enter a valid email"),

  password: z.string().min(8, "Password must be at least 8 characters"),
  roles: z.array(z.enum(ROLES)),
  name: personName(120),
});

export type UserAccountInput = z.infer<typeof userAccountSchema>;

export const employeeSchema = z.object({
  employeeCode: z.string().trim().min(1, "Employee code is required"),

  department: z.enum(DEPARTMENT),

  designation: z.string().trim(),

  joiningDate: z.string().min(1, "Joining date is required"),

  employmentStatus: z.enum(EmploymentStatus),
  branchId: z.string().trim().min(1, "Select a primary branch"),
  additionalBranchIds: z
  .array(z.string().trim().min(1))
  .max(100)
  .default([]),
});
export type EmployeeInput = z.infer<typeof employeeSchema>;

export const compensationSchema = z.object({
  monthlySalary: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid salary")
    .refine((value) => Number(value) > 0, "Salary must be greater than 0"),
  salaryEffectiveFrom: z.string().min(1, "Salary start date is required"),
});

export type CompensationInput = z.infer<typeof compensationSchema>;

const scheduleTime = (label: string) =>
  z
    .string()
    .min(1, `${label} is required`)
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, `${label} must be a time like 09:30`);

const workScheduleFields = {
  startTime: scheduleTime("Start time"),
  endTime: scheduleTime("End time"),
  scheduleEffectiveFrom: z.string().min(1, "Schedule start date is required"),
};

// Same-day shifts only: the end must be after the start (no night shifts in this office).
function endAfterStart(data: { startTime: string; endTime: string }, ctx: z.RefinementCtx) {
  if (data.startTime && data.endTime && data.endTime <= data.startTime) {
    ctx.addIssue({ code: "custom", path: ["endTime"], message: "End time must be after the start time." });
  }
}

export const workScheduleSchema = z.object(workScheduleFields).superRefine(endAfterStart);

export type WorkScheduleInput = z.infer<typeof workScheduleSchema>;

export const employeeFormSchema = z
  .object({
    ...userAccountSchema.shape,
    ...employeeSchema.shape,
    ...compensationSchema.shape,
    ...workScheduleFields,
  })
  .superRefine(endAfterStart);

export type CreateEmployeeFormValues = z.infer<typeof employeeFormSchema>;
export const editEmployeeFormSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email("Enter a valid email"),

    employeeCode: z
      .string()
      .trim()
      .min(1, "Employee code is required"),

    name: z
      .string()
      .trim()
      .min(1, "Name is required")
      .max(120)
      .refine(isPersonName, PERSON_NAME_MESSAGE),

    department: z.enum(DEPARTMENT),

    roles: z
      .array(z.enum(ROLES))
      .min(1, "Select at least one role"),

    designation: z
      .string()
      .trim(),

    joiningDate: z
      .string()
      .min(1, "Joining date is required"),

    employmentStatus: z.enum(EmploymentStatus),

    password: z
      .string()
      .max(128, "Password is too long")
      .optional()
      .or(z.literal("")),
      branchId: z.string().trim().min(1, "Select a primary branch"),

    // Extra branches (view/work access). The primary branch itself never changes.
    additionalBranchIds: z.array(z.string().trim().min(1)).max(100),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (new Set(data.additionalBranchIds).size !== data.additionalBranchIds.length) {
      ctx.addIssue({ code: "custom", path: ["additionalBranchIds"], message: "A branch is selected twice." });
    }
    if (data.additionalBranchIds.includes(data.branchId)) {
      ctx.addIssue({ code: "custom", path: ["additionalBranchIds"], message: "The primary branch cannot also be an extra branch." });
    }
  });

export type EditEmployeeFormValues = z.infer<
  typeof editEmployeeFormSchema
>;
export const deactivateEmployeesSchema = z
  .object({
    employeeIds: z
      .array(z.string().min(1))
      .min(1, "At least one employee is required")
      .max(100),
  })
  .strict();

export type DeactivateEmployeesInput = z.infer<
  typeof deactivateEmployeesSchema
>;
