import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";

import type {
  EmployeeListResponse,
} from "@/features/users/types";

export type GetEmployeesParams = {
  from: string;
  to: string;
  pageIndex: number;
  pageSize: number;
  search?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
};

export async function getEmployees({
  from,
  to,
  pageIndex,
  pageSize,
  search,
  sortBy = "name",
  sortOrder = "asc",
}: GetEmployeesParams, branchId: string): Promise<EmployeeListResponse> {
  const params = new URLSearchParams({
    from,
    to,
    page: String(pageIndex + 1),
    limit: String(pageSize),
    sortBy,
    sortOrder,
  });

  if (search?.trim()) {
    params.set("search", search.trim());
  }

  const response = await apiFetch<EmployeeListResponse>(
    `/api/users?${params.toString()}`,
    { headers: branchHeaders(branchId) },
  );

  return response.data;
}