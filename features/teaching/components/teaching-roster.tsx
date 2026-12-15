"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createColumnHelper, type ColumnDef } from "@tanstack/react-table";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, CalendarCheck2, RefreshCw, TriangleAlert, UsersRound } from "lucide-react";

import Container from "@/components/resuable-components/container";
import { DataShowingCard } from "@/components/resuable-components/data-showing-card";
import { InitialsAvatar } from "@/components/resuable-components/initials-avatar";
import { DataTable } from "@/components/table/data-table";
import { DataTableSkeleton } from "@/features/users/components/data-table-skelton";
import type { DataTableFeatures } from "@/components/table/data-table-features";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import { formatDateRangeLabel, type DateRangeValue } from "@/lib/date-range";
import { cn } from "@/lib/utils";
import { useBranchContext } from "@/providers/branch-provider";

import { examCountdown, formatScore, type Roster, type TeachingStudent } from "../api/use-teaching";
import { ROSTER_SEARCH_LIMIT } from "../schemas";
import { SPRINT_DAYS } from "../calendar";
import { StudentSprint } from "./student-sprint";
import { TodayClass } from "./today-class";

export type { TeachingStudent } from "../api/use-teaching";

const rosterHelper = createColumnHelper<DataTableFeatures, TeachingStudent>();
const studentHref = (range: DateRangeValue, student: string) => "/teaching?" + new URLSearchParams({ ...range, view: "all", student });

/** "Day 6 of 10" with a 10-segment bar, or Upcoming / Completed. */
function SprintCell({ row }: { row: TeachingStudent }) {
  const { phase, day } = row.sprint;
  return (
    <div className="min-w-28 space-y-1">
      <p className="text-sm">{row.status === "CANCELLED" ? <Badge variant="neutral">Stopped</Badge> : phase === "upcoming" ? `Starts ${row.startDate}` : phase === "completed" ? "Completed" : `Day ${day} of 10`}</p>
      <div className="flex gap-0.5" aria-hidden>
        {Array.from({ length: SPRINT_DAYS }, (_, index) => (
          <span key={index} className={cn("h-1.5 flex-1 rounded-full", index < day ? "bg-primary" : "bg-muted")} />
        ))}
      </div>
    </div>
  );
}

const rosterColumns = (range: DateRangeValue, today: string) => rosterHelper.columns([
  rosterHelper.accessor("studentName", {
    header: "Student",
    cell: ({ row }) => (
      <div className="flex min-w-48 items-center gap-3">
        <InitialsAvatar text={row.original.studentName} size="sm" />
        <div className="min-w-0">
          <Link href={studentHref(range, row.original.id)} className="block truncate font-medium hover:underline">
            {row.original.studentName || "Unnamed student"}
          </Link>
          <p className="truncate text-xs text-muted-foreground">{row.original.applicationCode} · {row.original.courseType}</p>
        </div>
      </div>
    ),
  }),
  rosterHelper.display({ id: "sprint", header: "Sprint", cell: ({ row }) => <SprintCell row={row.original} /> }),
  rosterHelper.accessor("attendancePercent", {
    header: "Attendance",
    cell: ({ row }) => row.original.attendancePercent === null ? <span className="text-muted-foreground">—</span> : (
      <span className={cn("tabular-nums", (row.original.absences >= 2 || row.original.unmarked > 0) && "font-medium text-amber-700 dark:text-amber-400")}>
        {row.original.attendancePercent}%{row.original.absences ? ` · ${row.original.absences} absent` : ""}{row.original.unmarked ? ` · ${row.original.unmarked} not marked` : ""}
      </span>
    ),
  }),
  rosterHelper.display({
    id: "mock", header: "Latest mock",
    cell: ({ row }) => {
      const mock = row.original.latestMock;
      if (!mock) return <span className="text-muted-foreground">—</span>;
      const met = row.original.targetScore !== null && mock.overall >= row.original.targetScore;
      return <span className="tabular-nums">{formatScore(mock.overall, mock.courseType)}{row.original.targetScore !== null && <span className={cn("ml-1 text-xs", met ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>/ {formatScore(row.original.targetScore, row.original.courseType)}</span>}</span>;
    },
  }),
  rosterHelper.accessor("finalExamDate", {
    header: "Exam",
    cell: ({ row }) => row.original.finalExamDate
      ? <div><p className="text-sm">{row.original.finalExamDate}</p><p className="text-xs text-muted-foreground">{examCountdown(row.original.finalExamDate, today)}</p></div>
      : <span className="text-muted-foreground">Not booked</span>,
  }),
  rosterHelper.display({
    id: "alerts", header: "Alerts",
    cell: ({ row }) => (
      <div className="flex flex-wrap gap-1">
        {row.original.urgentPrepOpen && <Badge variant="danger">Urgent prep</Badge>}
        {row.original.parentContactOpen > 0 && <Badge variant="warning">Parents to call</Badge>}
        {!row.original.urgentPrepOpen && row.original.parentContactOpen === 0 && <span className="text-muted-foreground">—</span>}
      </div>
    ),
  }),
  rosterHelper.accessor((row) => row.teacher.name, { id: "teacher", header: "Teacher" }),
  rosterHelper.accessor((row) => row.branch.name, { id: "branch", header: "Branch" }),
]) as ColumnDef<DataTableFeatures, TeachingStudent>[];

/** Teaching: "Today's class" (quick marking) or "All students" (roster → one student). */
export function TeachingRoster({ range, student, view }: { range: DateRangeValue; student: string; view: "today" | "all" }) {
  const tabs = (
    <div role="tablist" aria-label="Teaching view" className="mb-5 inline-flex rounded-xl border border-border/80 bg-muted/40 p-1">
      {(["today", "all"] as const).map((tab) => (
        <Link key={tab} role="tab" aria-selected={view === tab} href={"/teaching?" + new URLSearchParams({ ...range, view: tab })}
          className={cn("rounded-lg px-3.5 py-1.5 text-sm transition-colors", view === tab ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {tab === "today" ? "Today's class" : "All students"}
        </Link>
      ))}
    </div>
  );
  if (!student && view === "today") return <>{tabs}<TodayClass /></>;
  return <>{!student && tabs}<StudentsRoster range={range} student={student} /></>;
}

function StudentsRoster({ range, student }: { range: DateRangeValue; student: string }) {
  const router = useRouter();
  const { selectedBranchId, isReady } = useBranchContext();
  const [selection, setSelection] = useState<{ scope: string; pageIndex: number }>();
  const [search, setSearch] = useState("");
  const searchTerm = useDebouncedValue(search.trim());
  const rosterScope = [selectedBranchId, range.from, range.to, student].join(":");
  const scope = rosterScope + ":" + searchTerm;
  const pageIndex = selection?.scope === scope ? selection.pageIndex : 0;
  const params = new URLSearchParams({ ...range, page: String(pageIndex + 1), ...(student ? { student } : { search: searchTerm }) });
  const roster = useQuery({
    queryKey: ["teaching", "roster", rosterScope, pageIndex, student ? "" : searchTerm],
    placeholderData: (previous, query) => query?.queryKey[2] === rosterScope ? previous : undefined,
    queryFn: async () => (await apiFetch<Roster>("/api/teaching?" + params, { headers: branchHeaders(selectedBranchId) })).data,
    enabled: isReady && selectedBranchId !== null,
  });
  const rosterHref = "/teaching?" + new URLSearchParams({ ...range, view: "all" });
  if (roster.isError) {
    return <Container>
      <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 p-8 text-center">
        <AlertCircle className="size-5 text-destructive" />
        <p className="text-sm font-semibold">Unable to load Teaching</p>
        <p className="max-w-sm text-sm text-muted-foreground">{roster.error.message}</p>
        <Button variant="outline" size="sm" onClick={() => roster.refetch()}><RefreshCw className="size-4" /> Try again</Button>
      </div>
    </Container>;
  }

  if (student) {
    if (roster.isPending) return (
      <Container>
        <div aria-busy="true" aria-label="Loading student" role="region" className="space-y-5">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" nativeButton={false} render={<Link href={rosterHref} />} aria-label="Back to Teaching">
              <ArrowLeft className="size-4" />
            </Button>
            <Skeleton className="size-8 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-5 w-40 max-w-full" /><Skeleton className="h-4 w-72 max-w-full" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-20 rounded-xl" />)}</div>
          <div className="grid grid-cols-5 gap-2 lg:grid-cols-10">{Array.from({ length: SPRINT_DAYS }, (_, index) => <Skeleton key={index} className="h-20 rounded-lg" />)}</div>
        </div>
      </Container>
    );
    const row = roster.data.students[0];
    return row ? <StudentSprint key={row.id} row={row} today={roster.data.today} backHref={rosterHref} /> : <Container>
      <Button variant="outline" nativeButton={false} render={<Link href={rosterHref} />}>Back to Teaching</Button>
      <p className="mt-4 text-sm text-muted-foreground">This student is unavailable.</p>
    </Container>;
  }

  const dateRange = formatDateRangeLabel(range);
  const pagination = { pageIndex, pageSize: roster.data?.pageSize ?? 25 };
  const loadingValue = <Skeleton className="h-7 w-12 sm:h-8" />;
  const data = roster.data;
  return (
    <div role="region" aria-label="Teaching students" aria-busy={roster.isPending}>
      <section className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <DataShowingCard title="Students" dateRange={dateRange} value={data?.count.toLocaleString() ?? loadingValue}
          change={data ? `${data.ielts} IELTS · ${data.pte} PTE` : "Sprints in the selected dates"} icon={UsersRound} />
        <DataShowingCard title="Need attention" dateRange={dateRange} value={data?.needAttention.toLocaleString() ?? loadingValue}
          change="Parents to call or an urgent prep request" icon={TriangleAlert} variant="danger" />
        <DataShowingCard title="Exams this week" dateRange="Next 7 days" value={data?.examsSoon.toLocaleString() ?? loadingValue}
          change="Booked exams in the next 7 days" icon={CalendarCheck2} variant="success" />
      </section>
      <Container>
        <div className="mb-6 space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">All students</h1>
          <p className="text-sm text-muted-foreground">Select a student to see the 10 days, mock tests, private log and exam booking.</p>
        </div>
        {roster.isPending ? <DataTableSkeleton columns={8} showTopAction={false} toolbarActions={1} lastColumnAction={false} /> :
        <DataTable columns={rosterColumns(range, roster.data.today)} data={roster.data.students} getRowId={(row) => row.id}
          manualPagination rowCount={roster.data.count} pagination={pagination}
          onPaginationChange={(updater) => {
            const next = typeof updater === "function" ? updater(pagination) : updater;
            setSelection({ scope, pageIndex: next.pageIndex });
          }}
          onRowClick={(row) => router.push(studentHref(range, row.id))}
          isFetching={roster.isFetching} emptyMessage={searchTerm ? "No students match your search." : "No students match the selected branch and dates."}
          search={search} onSearchChange={(value) => setSearch(value.slice(0, ROSTER_SEARCH_LIMIT))}
          searchPlaceholder="Search student name or application code..."
          showSearch showColumns showDeleteAction={false} />}
      </Container>
    </div>
  );
}
