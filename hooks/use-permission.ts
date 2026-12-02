"use client";

/**
 * Permission checks for client components. Roles come from PermissionProvider (set by the
 * (main) layout from the server session), so the answer is ready on the first render.
 *
 *   const canCreate = usePermission("EMPLOYEE_CREATE");
 *   const canSeeLeads = useAnyPermission(["LEAD_READ_ALL", "TELECALLING_READ"]);
 */
export { usePermission, useAnyPermission } from "@/providers/permission-provider";
