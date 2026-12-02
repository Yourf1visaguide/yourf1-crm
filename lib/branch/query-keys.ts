/** Branch list for the header selector (per signed-in user). */
export const branchSelectorKey = (userId: string) => ["branches", "selector", userId] as const;

/** Include this scope in every branch-dependent TanStack Query key. */
export function branchQueryScope(branchId: string | null | undefined) {
  return branchId ?? "branch-context-not-ready";
}