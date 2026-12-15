import { ShieldAlert } from "lucide-react";

import Container from "@/components/resuable-components/container";
import { getCurrentUser } from "@/lib/auth/get-current-user-server-side";
import { hasPermission } from "@/lib/auth/branch-access";
import { BranchSummaryCards } from "@/features/branches/components/branch-summary-cards";
import { BranchesTable } from "@/features/branches/components/branches-table";

// Branch management is for administrators (BRANCH_UPDATE); the APIs enforce this too.
export const metadata = { title: "Branches · Settings" };

export default async function BranchesPage() {
  const user = await getCurrentUser();

  if (!user || !hasPermission(user.roles, "BRANCH_UPDATE")) {
    return (
      <Container>
        <div className="flex min-h-80 flex-col items-center justify-center gap-3 text-center">
          <ShieldAlert className="size-6 text-muted-foreground" />
          <h1 className="text-lg font-semibold">Administrators only</h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            Only administrators can manage branches.
          </p>
        </div>
      </Container>
    );
  }

  return (
    <div>
      <section>
        <BranchSummaryCards />
      </section>

      <Container>
        <BranchesTable />
      </Container>
    </div>
  );
}
