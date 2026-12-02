import { PermissionGate } from "@/components/auth/permission-gate";

// All of Settings (General, Branches, Integrations, Inbound events) is admin-only.
// The header branch selector is separate and stays available to everyone.
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <PermissionGate anyOf={["BRANCH_UPDATE"]} message="Only administrators can open Settings.">
      {children}
    </PermissionGate>
  );
}
