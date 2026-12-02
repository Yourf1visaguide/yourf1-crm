"use client";

import * as React from "react";

import { hasPermission } from "@/lib/auth/has-permission-client";
import type { Permission } from "@/lib/auth/permissions";
import type { ROLES } from "@/prisma/generated/prisma/enums";

/**
 * Signed-in user's roles, given by the (main) layout from the server-side session, so every
 * client component knows its permissions on the FIRST render (no flash, no wait for /api/me).
 *
 * UI only: hiding a button is convenience. The APIs and page guards are the real protection.
 */
type PermissionContextValue = {
  roles: readonly ROLES[];
  name: string | null;
  email: string;
};

const PermissionContext = React.createContext<PermissionContextValue | null>(null);

export function PermissionProvider({
  roles,
  name,
  email,
  children,
}: PermissionContextValue & { children: React.ReactNode }) {
  const value = React.useMemo(() => ({ roles, name, email }), [roles, name, email]);
  return <PermissionContext.Provider value={value}>{children}</PermissionContext.Provider>;
}

function usePermissionContext(): PermissionContextValue {
  const context = React.useContext(PermissionContext);
  if (!context) throw new Error("PermissionProvider is missing (it is set up in app/(main)/layout.tsx).");
  return context;
}

/** The signed-in user's roles and display info. */
export function useSessionUser() {
  return usePermissionContext();
}

/** True when the user has this permission. */
export function usePermission(permission: Permission): boolean {
  const { roles } = usePermissionContext();
  return hasPermission([...roles], permission);
}

/** True when the user has at least one of these permissions. */
export function useAnyPermission(permissions: readonly Permission[]): boolean {
  const { roles } = usePermissionContext();
  return permissions.some((permission) => hasPermission([...roles], permission));
}
