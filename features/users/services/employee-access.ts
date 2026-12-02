import "server-only";

import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import {
  getAccessibleBranchIds,
  type BranchAccessActor,
} from "@/lib/auth/branch-access";

/**
 * Branch guard for actions on specific employees (by their primary branch).
 * - Not in an accessible branch -> 404 (other branches' staff stay hidden).
 * - "write" on an inactive branch -> 403 read-only (admins included).
 */
export async function assertEmployeesInActorBranches(
  actor: BranchAccessActor,
  employeeIds: string[],
  mode: "read" | "write",
): Promise<void> {
  const ids = [...new Set(employeeIds)];

  const employees = await prisma.employee.findMany({
    where: { id: { in: ids } },
    select: {
      user: {
        select: {
          branchId: true,
          branch: { select: { isActive: true } },
        },
      },
    },
  });

  const accessibleIds = getAccessibleBranchIds(actor);

  const allVisible =
    employees.length === ids.length &&
    employees.every(
      ({ user }) =>
        accessibleIds === null ||
        (user.branchId !== null && accessibleIds.includes(user.branchId)),
    );

  if (!allVisible) {
    throw new ApiError(
      "NOT_FOUND",
      ids.length === 1
        ? "Employee not found."
        : "One or more selected employees could not be found.",
      404,
    );
  }

  if (mode === "write" && employees.some(({ user }) => user.branch && !user.branch.isActive)) {
    throw new ApiError(
      "BRANCH_READ_ONLY",
      "This employee belongs to an inactive branch. Its data is read-only.",
      403,
    );
  }
}
