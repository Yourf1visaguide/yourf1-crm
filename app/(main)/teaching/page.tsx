import { PermissionGate } from "@/components/auth/permission-gate";
import { resolveDateRange } from "@/lib/date-range";
import { TeachingRoster } from "@/features/teaching/components/teaching-roster";

export const metadata = { title: "Teaching" };

/** Teaching: "Today's class" (default) or "All students"; ?student=<id> opens one sprint. */
export default async function TeachingPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; student?: string; view?: string }> }) {
  const params = await searchParams;
  const student = typeof params.student === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(params.student) ? params.student : "";
  const view = params.view === "all" ? "all" : "today";
  return (
    <PermissionGate anyOf={["TEACHING_READ"]}>
      <TeachingRoster range={resolveDateRange(params)} student={student} view={view} />
    </PermissionGate>
  );
}
