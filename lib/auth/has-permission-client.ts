import { ROLE_PERMISSIONS } from "./role-permission-mapping";
import { type Permission } from "./permissions";
// Browser-safe enums, never the Prisma client (see role-permission-mapping.ts).
import type { ROLES } from "@/prisma/generated/prisma/enums";

export function hasPermission(
  roles: ROLES[],
  permission: Permission
): boolean {
  return roles.some((role) =>
    ROLE_PERMISSIONS[role].includes(permission)
  );
}



// const canCreateEmployee = hasPermission(
//   currentUser.roles,
//   PERMISSIONS.EMPLOYEE_CREATE
// );

// return (
//   <>
//     {canCreateEmployee && (
//       <Button>Create employee</Button>
//     )}
//   </>
// );