import "server-only";

import { ROLES } from "@/prisma/generated/prisma/client";
import { ApiError } from "@/lib/api-error";

/**
 * Admin protection rules.
 *
 * Non-admin managers (e.g. HR) can create employees, change roles,
 * update details and deactivate accounts — but the ADMIN role and
 * existing ADMIN accounts are reserved for administrators:
 *
 * 1. Only an ADMIN can grant the ADMIN role (on create or update).
 * 2. Only an ADMIN can modify, reset the password of, or deactivate
 *    an account that currently holds the ADMIN role.
 */

export function isAdmin(roles: readonly ROLES[]): boolean {
  return roles.includes(ROLES.ADMIN);
}

/** Rule 1: block assigning ADMIN unless the actor is an ADMIN. */
export function assertCanAssignRoles(
  actorRoles: readonly ROLES[],
  nextRoles: readonly ROLES[],
): void {
  if (isAdmin(actorRoles)) return;

  if (nextRoles.includes(ROLES.ADMIN)) {
    throw new ApiError(
      "ROLE_ASSIGNMENT_FORBIDDEN",
      "Only an administrator can assign the ADMIN role.",
      403,
    );
  }
}

/** Rule 2: block changes to an existing ADMIN account unless the actor is an ADMIN. */
export function assertCanManageAccount(
  actorRoles: readonly ROLES[],
  targetRoles: readonly ROLES[],
): void {
  if (isAdmin(actorRoles)) return;

  if (isAdmin(targetRoles)) {
    throw new ApiError(
      "FORBIDDEN",
      "Only an administrator can modify an administrator account.",
      403,
    );
  }
}
