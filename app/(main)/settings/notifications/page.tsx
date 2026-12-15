import Container from "@/components/resuable-components/container";
import { PermissionGate } from "@/components/auth/permission-gate";
import { NotificationRulesSettings } from "@/features/notifications/components/notification-rules-settings";

// Who receives which notification. Admin only; every change is audited.
export const metadata = { title: "Notifications · Settings" };

export default function NotificationSettingsPage() {
  return (
    <PermissionGate anyOf={["NOTIFICATION_RULE_MANAGE"]}>
      <Container>
        <div className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight">Notification settings</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Choose who receives each notification. Role recipients only get notifications for branches they work in.
            Changes apply to new notifications.
          </p>
        </div>
        <NotificationRulesSettings />
      </Container>
    </PermissionGate>
  );
}
