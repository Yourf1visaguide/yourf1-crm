"use client";

import {
  useQuery,
} from "@tanstack/react-query";

import { useBranchContext } from "@/providers/branch-provider";

import {
  getOfficeReportSummary,
} from "./get-office-report-summary";

import {
  officeReportKeys,
} from "./office-report-query-keys";

type UseOfficeReportSummaryParams = {
  from: string;
  to: string;
};

export function useOfficeReportSummary({
  from,
  to,
}: UseOfficeReportSummaryParams) {
  const { selectedBranchId, isReady } = useBranchContext();

  return useQuery({
    queryKey:
      officeReportKeys.summary({
        branchId: selectedBranchId ?? "__unselected__",
        from,
        to,
      }),

    queryFn: () =>
      getOfficeReportSummary(
        {
          from,
          to,
        },
        selectedBranchId as string,
      ),

    enabled: isReady && selectedBranchId !== null,

    staleTime: 30 * 1000,

    retry: false,
  });
}
