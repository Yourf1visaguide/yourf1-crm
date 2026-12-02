import React from "react";

import { PermissionGate } from "@/components/auth/permission-gate";
import UserSheetProviders from "@/features/users/providers/user-sheet-providers";

// Users (employees): Admin + HR only.
function UsersLayout({ children }: { children: React.ReactNode }) {
  return (
    <PermissionGate anyOf={["EMPLOYEE_READ"]}>
      <div>
        {children}
        <UserSheetProviders />
      </div>
    </PermissionGate>
  );
}

export default UsersLayout;
