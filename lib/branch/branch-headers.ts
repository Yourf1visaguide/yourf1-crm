/**
 * Header the server reads (resolve-branch-context.ts) to pick the branch.
 * Pass the same branchId that is used in the query key.
 * "all" is allowed only for users with BRANCH_ACCESS_ALL (checked server-side).
 */
export function branchHeaders(branchId: string | null | undefined): Record<string, string> {
  return branchId ? { "x-branch-id": branchId } : {};
}

