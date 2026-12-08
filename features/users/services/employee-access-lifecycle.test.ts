import { beforeEach, describe, expect, it, vi } from "vitest";
import { canUseAccount } from "@/lib/auth/account-status";
import { editEmployeeFormSchema, userAccountSchema } from "../schemas/user-schema";
import type { EmploymentStatus } from "@/prisma/generated/prisma/enums";

const fake = vi.hoisted(() => ({
  state: { isActive: true, employmentStatus: "ACTIVE" as EmploymentStatus, sessions: 2 },
  kick: vi.fn(),
}));
vi.mock("@/features/chat/server/refresh-access", () => ({ refreshChatAccess: fake.kick }));
vi.mock("@/lib/auth", () => ({ auth: {} }));
vi.mock("@/lib/audit/audit", () => ({ writeAudit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: async (work: (tx: unknown) => Promise<unknown>) => work({
      $queryRaw: vi.fn(),
      employee: {
        findUnique: () => ({ id: "staff", userId: "user", employeeCode: "EMP", department: "ADMIN",
          joiningDate: new Date("2026-01-01"), employmentStatus: fake.state.employmentStatus,
          user: { name: "Staff", email: "staff@example.test", branchId: "one", roles: ["RECEPTION"], isActive: fake.state.isActive } }),
        update: ({ data }: { data: { employmentStatus: EmploymentStatus } }) => { fake.state.employmentStatus = data.employmentStatus; },
        findUniqueOrThrow: () => ({ user: { id: "user" } }),
      },
      user: { update: ({ data }: { data: { isActive: boolean } }) => { fake.state.isActive = data.isActive; } },
      userBranchAccess: { findMany: () => [] },
      session: { deleteMany: () => { fake.state.sessions = 0; } },
    }),
  },
}));
import { updateEmployee } from "./employee-service";

const form = { name: "Staff", email: "staff@example.test", employeeCode: "EMP", designation: "Staff",
  department: "ADMIN", roles: ["RECEPTION"], joiningDate: "2026-01-01", branchId: "one", additionalBranchIds: [] };
const actor = { id: "manager", employeeId: "manager", roles: ["ADMIN" as const] };
const access = () => canUseAccount({ isActive: fake.state.isActive, employee: { employmentStatus: fake.state.employmentStatus } });

describe("staff access through the employee edit service", () => {
  beforeEach(() => { Object.assign(fake.state, { isActive: true, employmentStatus: "ACTIVE", sessions: 2 }); fake.kick.mockClear(); });
  it.each(["INACTIVE", "TERMINATED"] as const)("revokes sessions on %s and requires fresh login after reactivation", async (status) => {
    await updateEmployee("staff", editEmployeeFormSchema.parse({ ...form, employmentStatus: status }), actor);
    expect(access()).toBe(false);
    expect(fake.state.sessions).toBe(0);
    expect(fake.kick).toHaveBeenCalledWith("user");
    await updateEmployee("staff", editEmployeeFormSchema.parse({ ...form, employmentStatus: "ACTIVE" }), actor);
    expect(access()).toBe(true);
    expect(fake.state.sessions).toBe(0);
  });
  it("denies both historical mismatches and fixes a disabled login on explicit active save", async () => {
    fake.state.employmentStatus = "TERMINATED";
    expect(access()).toBe(false);
    fake.state.employmentStatus = "ACTIVE";
    fake.state.isActive = false;
    expect(access()).toBe(false);
    await updateEmployee("staff", editEmployeeFormSchema.parse({ ...form, employmentStatus: "ACTIVE" }), actor);
    expect(access()).toBe(true);
    expect(fake.state.sessions).toBe(0);
  });
  it("keeps the same eight-character minimum for create and reset and permits an empty edit", () => {
    for (const password of ["short", "12345678"]) {
      expect(userAccountSchema.safeParse({ ...form, password }).success).toBe(password.length >= 8);
      expect(editEmployeeFormSchema.safeParse({ ...form, employmentStatus: "ACTIVE", password }).success).toBe(password.length >= 8);
    }
    expect(editEmployeeFormSchema.safeParse({ ...form, employmentStatus: "ACTIVE", password: "" }).success).toBe(true);
  });
});
