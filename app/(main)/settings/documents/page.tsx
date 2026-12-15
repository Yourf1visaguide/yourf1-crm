import Container from "@/components/resuable-components/container";
import { PermissionGate } from "@/components/auth/permission-gate";
import { DocumentListSettings } from "@/features/documents/components/document-list-settings";

// The documents asked for each visa type. Admin only; every change is audited.
export const metadata = { title: "Documents · Settings" };

export default function DocumentSettingsPage() {
  return (
    <PermissionGate anyOf={["SETTINGS_MANAGE"]}>
      <Container>
        <div className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            The documents collected for each visa type. Every converted client gets this checklist. Nothing here blocks an application; switch on
            &ldquo;Alert when missing&rdquo; for the documents the team must chase.
          </p>
        </div>
        <DocumentListSettings />
      </Container>
    </PermissionGate>
  );
}
