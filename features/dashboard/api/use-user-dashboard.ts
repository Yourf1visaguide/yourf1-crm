"use client";

import { useQuery } from "@tanstack/react-query";

import { useBranchContext } from "@/providers/branch-provider";
import { usersKeys } from "@/features/users/api/users-keys";
import { getUserDashboard } from "./get-user-dashboard";

/** Employee summary cards for the selected branch and date range. */
export function useUserDashboard({ from, to }: { from: string; to: string }) {
  const { selectedBranchId, isReady } = useBranchContext();

  return useQuery({
    queryKey: usersKeys.summary(selectedBranchId ?? "__unselected__", { from, to }),
    queryFn: () => getUserDashboard({ from, to }, selectedBranchId as string),
    enabled: isReady && selectedBranchId !== null,
    staleTime: 30 * 1000,
    retry: false,
  });
}
