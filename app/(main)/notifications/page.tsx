import Container from "@/components/resuable-components/container";
import { NotificationCenter } from "@/features/notifications/components/notification-center";

// Everyone signed in has their own notifications (the API returns only theirs).
export const metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <Container>
      <NotificationCenter />
    </Container>
  );
}
