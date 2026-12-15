import { Suspense } from "react";

import { PermissionGate } from "@/components/auth/permission-gate";
import { ClientProfilePage } from "@/features/client-profile/components/client-profile-page";

type ClientProfileRouteProps = { params: Promise<{ id: string }> };

/**
 * Client profile (shared by Clients, Telecalling, Counselling and Filing). Who may open it and which
 * leads/sections they see is decided by the API for each person (features/client-profile/rules.ts).
 */
export const metadata = { title: "Client profile" };

export default async function ClientProfileRoute({ params }: ClientProfileRouteProps) {
  const { id } = await params;
  return (
    <PermissionGate anyOf={["CLIENT_PROFILE_READ"]} message="You do not have access to client profiles.">
      <Suspense fallback={null}>
        <ClientProfilePage clientId={id} />
      </Suspense>
    </PermissionGate>
  );
}
