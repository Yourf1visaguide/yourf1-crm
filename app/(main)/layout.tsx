import { redirect } from "next/navigation";
import { ThemeProvider } from "next-themes";

import DashboardShell from "@/components/layout/DashboardShell";
import { getCurrentUser } from "@/lib/auth/get-current-user-server-side";
import { BranchProvider } from "@/providers/branch-provider";
import { PermissionProvider } from "@/providers/permission-provider";
import { BranchInactiveScreen } from "@/components/branch/branch-inactive-screen";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  if (user.branchLocked) {
    return <BranchInactiveScreen branchName={user.branch?.name ?? null} />;
  }

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem
    >
      {/* Roles from the server session: buttons and links know permissions on first render. */}
      <PermissionProvider roles={user.roles} name={user.name} email={user.email}>
        <BranchProvider userId={user.id} primaryBranchId={user.branchId}>
          <DashboardShell user={user}>
            {children}
          </DashboardShell>
        </BranchProvider>
      </PermissionProvider>
    </ThemeProvider>
  );
}