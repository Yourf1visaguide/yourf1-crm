"use client";

import type { ReactNode } from "react";

import { useAnyPermission } from "@/hooks/use-permission";
import type { Permission } from "@/lib/auth/permissions";

type CanProps = {
  // Shown when the user has at least one of these permissions.
  anyOf: Permission | readonly Permission[];
  children: ReactNode;
  fallback?: ReactNode;
};

/**
 * Show children only to users with the permission(s). For buttons/links a role never has.
 * (UI convenience only; the API refuses the action anyway.)
 *
 *   <Can anyOf="EMPLOYEE_CREATE"><Button>Add employee</Button></Can>
 */
export function Can({ anyOf, children, fallback = null }: CanProps) {
  const allowed = useAnyPermission(typeof anyOf === "string" ? [anyOf] : anyOf);
  return <>{allowed ? children : fallback}</>;
}
