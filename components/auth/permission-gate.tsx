import "server-only";

import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";

import Container from "@/components/resuable-components/container";
import { getCurrentUser } from "@/lib/auth/get-current-user-server-side";
import { hasPermission } from "@/lib/auth/branch-access";
import type { Permission } from "@/lib/auth/permissions";

type PermissionGateProps = {
  // The page is shown when the user has at least one of these permissions.
  anyOf: readonly Permission[];
  children: ReactNode;
  // Shown on the "no access" screen, e.g. "Only administrators can manage settings."
  message?: string;
};

/**
 * Server-side page guard: checked before anything renders, so opening a URL you may not use
 * shows "No access" instead of a broken page. The page's APIs enforce the same permissions.
 *
 *   <PermissionGate anyOf={["EMPLOYEE_READ"]}>...</PermissionGate>
 */
export async function PermissionGate({ anyOf, children, message }: PermissionGateProps) {
  const user = await getCurrentUser();
  const allowed = Boolean(user && anyOf.some((permission) => hasPermission(user.roles, permission)));

  if (allowed) return <>{children}</>;

  return (
    <Container>
      <div className="flex min-h-80 flex-col items-center justify-center gap-3 text-center">
        <ShieldAlert className="size-6 text-muted-foreground" />
        <h1 className="text-lg font-semibold">No access</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          {message ?? "Your role does not include this section. Ask an administrator if you need it."}
        </p>
      </div>
    </Container>
  );
}
