// Every branch query starts with "branches", so invalidating branchKeys.all also
// refreshes the header branch selector and branch dropdowns in other forms.
export const branchKeys = {
  all: ["branches"] as const,
  manage: () => [...branchKeys.all, "manage"] as const,
  detail: (branchId: string) => [...branchKeys.all, "detail", branchId] as const,
  impact: (branchId: string) => [...branchKeys.all, "impact", branchId] as const,
};
