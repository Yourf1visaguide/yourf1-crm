import Container from "@/components/resuable-components/container";
import { UsersTable } from "@/features/users/components/users-table";
import { UserSummarySection } from "@/features/dashboard/components/user-summary-section";
import { resolveDateRange } from "@/lib/date-range";

type UsersPageProps = {
  searchParams: Promise<{
    from?: string;
    to?: string;
  }>;
};

// Same pattern as office reports: dates come from the URL (global DateFilter),
// branch comes from the global BranchSelector inside the client components.
export const metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: UsersPageProps) {
  const params = await searchParams;

  // The staff list opens on "All time" (cards and table use the same range).
  const { from, to } = resolveDateRange(params, "all");

  return (
    <div>
      <section>
        <UserSummarySection from={from} to={to} />
      </section>

      <Container>
        <UsersTable from={from} to={to} />
      </Container>
    </div>
  );
}
