"use client";

import { getOfficeReports } from "./get-office-reports";
import { officeReportKeys } from "./office-report-query-keys";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useBranchContext } from "@/providers/branch-provider";

type UseOfficeReportsParams = {
  from: string;
  to: string;
  pageIndex: number;
  pageSize: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
};

export function useOfficeReports({
  from,
  to,
  pageIndex,
  pageSize,
  sortBy = "reportDate",
  sortOrder = "desc",
}: UseOfficeReportsParams) {
  const { selectedBranchId, isReady } = useBranchContext();
  const branchKey = selectedBranchId ?? "__unselected__";

  return useQuery({
    queryKey: officeReportKeys.list({
      branchId: branchKey,
      from,
      to,
      pageIndex,
      pageSize,
      sortBy,
      sortOrder,
    }),

    queryFn: () =>
      getOfficeReports(
        {
          from,
          to,
          pageIndex,
          pageSize,
          sortBy,
          sortOrder,
        },
        selectedBranchId as string,
      ),

    enabled: isReady && selectedBranchId !== null,

    // Keep old rows while paging, but never show another branch's rows.
    placeholderData: (previousData, previousQuery) => {
      const previousFilters = previousQuery?.queryKey[2] as
        | { branchId?: string }
        | undefined;

      return previousFilters?.branchId === branchKey
        ? keepPreviousData(previousData)
        : undefined;
    },

    staleTime: 30 * 1000,

    retry: false,
  });
}
