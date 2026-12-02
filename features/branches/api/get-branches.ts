import { apiFetch } from "@/lib/api-fetch";

export type BranchOption = {
  id: string;
  branchCode: string;
  name: string;
  city: string | null;
  state: string | null;
  isActive: boolean;
};

/** Active branches only (for choosing where new things go). */
export async function getBranches(): Promise<BranchOption[]> {
  const response = await apiFetch<BranchOption[]>(
    "/api/branches?active=true",
  );

  return response.data;
}

/** Every branch, including inactive ones (to show existing assignments). */
export async function getAllBranches(): Promise<BranchOption[]> {
  const response = await apiFetch<BranchOption[]>("/api/branches");

  return response.data;
}
