import "server-only";

import { getCurrentUser } from "./get-current-user-server-side";
import { ApiError } from "@/lib/api-error";
import { type Permission } from "./permissions";
import { ROLE_PERMISSIONS } from "./role-permission-mapping";

export async function requirePermission(permission: Permission) {
  const user = await getCurrentUser();

  if (!user) {
    throw new ApiError(
      "UNAUTHENTICATED",
      "User is not authenticated or active",
      401,
    );
  }

  const roles = user.roles;

  // Non-admins are locked out while their primary branch is inactive. Admins never are.
  if (user.branchLocked) {
    throw new ApiError(
      "BRANCH_INACTIVE",
      "Your branch has been deactivated. Please contact an administrator.",
      403,
    );
  }

  const hasPermission = roles.some((role) =>
    ROLE_PERMISSIONS[role].includes(permission),
  );

  if (!hasPermission) {
    throw new ApiError(
      "FORBIDDEN",
      "You do not have permission to perform this action",
      403,
    );
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    username: user.username,
    employeeId: user.employee?.id ?? null,
    roles,
    branchId: user.branchId,
    branchAccesses: user.branchAccesses,
  };
}
