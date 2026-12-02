"use client";

import * as React from "react";

import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { useBranchContext } from "@/providers/branch-provider";

/**
 * Wrap create/edit/delete handlers so they explain, instead of failing,
 * when the target branch is inactive (read-only). The server enforces this too.
 *
 * guard(action)           -> checks the branch selected in the header
 * guard(action, branchId) -> checks that record's branch (use in "All branches")
 */
export function useBranchWriteGuard() {
  const { branches, selectedBranch, isReadOnly } = useBranchContext();
  const { openConfirm } = useConfirmDialog();

  const findInactiveBranch = React.useCallback(
    (branchId?: string | null) => {
      if (branchId) {
        const branch = branches.find((item) => item.id === branchId);
        return branch && !branch.isActive ? branch : null;
      }
      return isReadOnly ? selectedBranch : null;
    },
    [branches, selectedBranch, isReadOnly],
  );

  const guard = React.useCallback(
    (action: () => void, branchId?: string | null) => {
      const inactiveBranch = findInactiveBranch(branchId);

      if (!inactiveBranch) {
        action();
        return;
      }

      openConfirm({
        title: "This branch is read-only",
        description: `${inactiveBranch.name} is inactive. Its data can be viewed but not changed. An administrator can reactivate the branch.`,
        confirmLabel: "OK",
        hideCancel: true,
        onConfirm: () => {},
      });
    },
    [findInactiveBranch, openConfirm],
  );

  const isBranchReadOnly = React.useCallback(
    (branchId?: string | null) => findInactiveBranch(branchId) !== null,
    [findInactiveBranch],
  );

  return { guard, isBranchReadOnly, isReadOnly };
}
