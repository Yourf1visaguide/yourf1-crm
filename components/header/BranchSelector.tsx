"use client";

import { Building2, ChevronDown, Globe2, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useBranchContext } from "@/providers/branch-provider";

const ALL_BRANCHES_VALUE = "all";

export default function BranchSelector() {
  const { branches, selectedBranchId, selectedBranch, isReadOnly, canSelectAll, isReady, isLoading, setSelectedBranchId } = useBranchContext();

  if (isLoading || !isReady) {
    return (
      <Button type="button" variant="secondary" size="sm" disabled className="gap-2">
        <Loader2 className="size-4 animate-spin" />
        <span className="hidden sm:inline">Loading branches</span>
      </Button>
    );
  }

  // Shown whenever there is something to pick, even if every branch is inactive.
  if (!branches.length && !canSelectAll) return null;

  const label = selectedBranchId === ALL_BRANCHES_VALUE ? "All branches" : selectedBranch?.name ?? "Select branch";
  const TriggerIcon = selectedBranchId === ALL_BRANCHES_VALUE ? Globe2 : isReadOnly ? Lock : Building2;

  return (
    <Select value={selectedBranchId ?? ""} onValueChange={(value) => { if (value) setSelectedBranchId(value); }}>
      <SelectTrigger
        size="default"
        aria-label={isReadOnly ? "Select branch (current branch is read-only)" : "Select branch"}
        title={isReadOnly ? "This branch is inactive: read-only" : undefined}
        className="max-w-52 gap-2 border-foreground/20 bg-secondary shadow-xs"
      >
        <TriggerIcon className={isReadOnly ? "size-4 shrink-0 text-amber-500" : "size-4 shrink-0"} />
        <SelectValue>{label}</SelectValue>
        <ChevronDown className="size-4 shrink-0 opacity-60" />
      </SelectTrigger>
      <SelectContent align="end">
        {branches.map((branch) => (
          <SelectItem key={branch.id} value={branch.id}>
            <span className="flex flex-col">
              <span className="flex items-center gap-1.5">
                {!branch.isActive && <Lock className="size-3 text-amber-500" />}
                {branch.name}
              </span>
              <span className="text-xs text-muted-foreground">
                {branch.isActive
                  ? [branch.city, branch.state].filter(Boolean).join(", ") || branch.branchCode
                  : "Inactive · read-only"}
              </span>
            </span>
          </SelectItem>
        ))}
        {canSelectAll && (
          <SelectItem value={ALL_BRANCHES_VALUE}>
            <span className="flex items-center gap-2"><Globe2 className="size-4" />All branches</span>
          </SelectItem>
        )}
      </SelectContent>
    </Select>
  );
}
