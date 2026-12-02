"use client";

import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

import { useBranchSheet } from "../store/use-branch-sheet";
import { useBranchImpact } from "../api/use-branch-impact";
import { useDeleteBranch } from "../api/use-branch-mutations";
import type { BranchListItem } from "../types";

// Shows live counts first; deleting is only offered when the branch is empty.
export default function DeleteBranchDialog() {
  const branch = useBranchSheet((state) => state.branch);
  if (!branch) return null;
  return <DeleteBranchDialogContent branch={branch} />;
}

function DeleteBranchDialogContent({ branch }: { branch: BranchListItem }) {
  const isOpen = useBranchSheet((state) => state.isOpen);
  const onOpen = useBranchSheet((state) => state.onOpen);
  const onClose = useBranchSheet((state) => state.onClose);

  const { data: impact, isPending, isError } = useBranchImpact(branch.id);
  const mutation = useDeleteBranch();

  async function handleDelete() {
    try {
      await mutation.mutateAsync(branch.id);
      onClose();
    } catch {
      // Shown below; keep the dialog open.
    }
  }

  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {branch.name}?</AlertDialogTitle>
          <AlertDialogDescription render={<div />}>
            {isPending && (
              <span className="flex items-center gap-2">
                <Loader2 className="size-4 animate-spin" />
                Checking what belongs to this branch...
              </span>
            )}

            {isError && <span className="text-destructive">Could not check this branch. Close and try again.</span>}

            {impact?.canDelete && (
              <div className="space-y-2 text-left">
                <p className="flex items-center gap-2 font-medium text-foreground">
                  <CheckCircle2 className="size-4 text-emerald-600" />
                  This branch has no records.
                </p>
                <p>It will be permanently deleted. This cannot be undone.</p>
                {impact.extraAccessGrants > 0 && (
                  <p>
                    {impact.extraAccessGrants} user{impact.extraAccessGrants === 1 ? "" : "s"} with extra access to this
                    branch will simply lose that access.
                  </p>
                )}
              </div>
            )}

            {impact && !impact.canDelete && (
              <div className="space-y-3 text-left">
                <p className="flex items-center gap-2 font-medium text-foreground">
                  <AlertTriangle className="size-4 text-amber-500" />
                  Only an empty branch can be deleted.
                </p>
                <ul className="divide-y rounded-lg border">
                  {impact.blockers.map((item) => (
                    <li key={item.key} className="flex items-center justify-between px-3 py-2 text-sm">
                      <span>{item.label}</span>
                      <span className="font-medium tabular-nums text-foreground">{item.count.toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
                <p>
                  To stop all work while keeping its data, deactivate the branch instead. Records stay read-only and the
                  branch can be reactivated at any time.
                </p>
              </div>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {mutation.error && (
          <p role="alert" className="text-sm text-destructive">
            {mutation.error.message}
          </p>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={mutation.isPending}>Cancel</AlertDialogCancel>

          {impact?.canDelete && (
            <AlertDialogAction variant="destructive" disabled={mutation.isPending} onClick={handleDelete}>
              {mutation.isPending ? "Deleting..." : "Delete permanently"}
            </AlertDialogAction>
          )}

          {impact && !impact.canDelete && impact.isActive && (
            <Button variant="destructive" onClick={() => onOpen("deactivate", branch)}>
              Deactivate instead
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
