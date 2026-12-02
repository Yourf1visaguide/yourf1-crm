"use client";

import {
  keepPreviousData,
  useQuery,
} from "@tanstack/react-query";

import { useBranchContext } from "@/providers/branch-provider";
import { getEmployees } from "./get-employees";
import { usersKeys } from "./users-keys";

type UseEmployeesParams = {
  from: string;
  to: string;
  pageIndex: number;
  pageSize: number;
  search?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
};

export function useEmployees({
  from,
  to,
  pageIndex,
  pageSize,
  search,
  sortBy = "name",
  sortOrder = "asc",
}: UseEmployeesParams) {
  const { selectedBranchId, isReady } = useBranchContext();
  const branchKey = selectedBranchId ?? "__unselected__";

  return useQuery({
    queryKey: usersKeys.list({
      branchId: branchKey,
      from,
      to,
      pageIndex,
      pageSize,
      search: search ?? "",
      sortBy,
      sortOrder,
    }),

    queryFn: () =>
      getEmployees(
        {
          from,
          to,
          pageIndex,
          pageSize,
          search,
          sortBy,
          sortOrder,
        },
        selectedBranchId as string,
      ),

    enabled: isReady && selectedBranchId !== null,

    // Keep old rows while paging/searching, but never show another branch's rows.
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
