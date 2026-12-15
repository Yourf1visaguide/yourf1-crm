import Container from "@/components/resuable-components/container";
import { PermissionGate } from "@/components/auth/permission-gate";
import { GeneralSettings } from "@/features/settings/components/general-settings";

// Settings → General: company settings (office hours, call alerts, fees, commissions). Admin only;
// every change is audited.
export const metadata = { title: "General · Settings" };

export default function GeneralSettingsPage() {
  return (
    <PermissionGate anyOf={["SETTINGS_MANAGE"]}>
      <Container>
        <div className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight">General settings</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Set the company default, then change any value for a single branch if it works differently. Amounts are copied onto
            records when they are created, so a change never alters past invoices or commissions.
          </p>
        </div>
        <GeneralSettings />
      </Container>
    </PermissionGate>
  );
}
