import type { EmploymentStatus } from "@/prisma/generated/prisma/enums";

export function canUseAccount(user: { isActive: boolean; employee: { employmentStatus: EmploymentStatus } | null } | null) {
  return user?.isActive === true && (!user.employee || user.employee.employmentStatus === "ACTIVE");
}
