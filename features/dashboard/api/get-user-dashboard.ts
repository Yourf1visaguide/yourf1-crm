"use client";

import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import type { UserDashboardData } from "../types";

type GetUserDashboardParams = {
  from: string;
  to: string;
};

export async function getUserDashboard(
  { from, to }: GetUserDashboardParams,
  branchId: string,
): Promise<UserDashboardData> {
  const searchParams = new URLSearchParams({ from, to });

  const response = await apiFetch<UserDashboardData>(
    `/api/dashboard/users?${searchParams.toString()}`,
    { headers: branchHeaders(branchId) },
  );

  return response.data;
}
