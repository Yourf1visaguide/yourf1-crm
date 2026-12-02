"use client";

import { Lock } from "lucide-react";

import { useBranchContext } from "@/providers/branch-provider";

// Shown on every page while the header selector points at an inactive branch.
export function ReadOnlyBranchBanner() {
  const { isReadOnly, selectedBranch } = useBranchContext();

  if (!isReadOnly || !selectedBranch) return null;

  return (
    <div
      role="status"
      className="mb-4 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm"
    >
      <Lock className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <p className="leading-6 text-foreground">
        <span className="font-medium">{selectedBranch.name}</span> is inactive.{" "}
        <span className="text-muted-foreground">
          You are viewing it in read-only mode: data can be viewed but not added, edited or deleted.
        </span>
      </p>
    </div>
  );
}
