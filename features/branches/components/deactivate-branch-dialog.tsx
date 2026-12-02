"use client";

import * as React from "react";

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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/hooks/use-current-user";

import { useBranchSheet } from "../store/use-branch-sheet";
import { useSetBranchStatus } from "../api/use-branch-mutations";

// Deactivation needs a reason and shows who is affected before confirming.
export default function DeactivateBranchDialog() {
  const isOpen = useBranchSheet((state) => state.isOpen);
  const branch = useBranchSheet((state) => state.branch);
  const onClose = useBranchSheet((state) => state.onClose);

  const { data: currentUser } = useCurrentUser();
  const mutation = useSetBranchStatus();

  const [reason, setReason] = React.useState("");
  const trimmed = reason.trim();
  const reasonError = trimmed.length > 0 && trimmed.length < 5 ? "Give a short reason (at least 5 characters)." : null;

  if (!branch) return null;

  const isOwnBranch = currentUser?.branchId === branch.id;

  async function handleConfirm() {
    if (!branch || trimmed.length < 5) return;
    try {
      await mutation.mutateAsync({ branchId: branch.id, input: { active: false, reason: trimmed } });
      onClose();
    } catch {
      // Toast shows the error; keep the dialog open.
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
          <AlertDialogTitle>Deactivate {branch.name}?</AlertDialogTitle>
          <AlertDialogDescription render={<div />}>
            <ul className="list-disc space-y-1 pl-5 text-left">
              <li>
                <strong>{branch.activeStaff}</strong> active staff member{branch.activeStaff === 1 ? "" : "s"} whose primary
                branch is {branch.name} will be locked out of the CRM.
              </li>
              <li>All of this branch&apos;s data becomes read-only (admins included). Nothing is deleted.</li>
              <li>Administrators keep their access and can reactivate the branch at any time.</li>
              {isOwnBranch && (
                <li className="font-medium text-amber-600 dark:text-amber-400">
                  This is your own branch. You will keep access as an administrator.
                </li>
              )}
            </ul>
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-2">
          <Label htmlFor="deactivation-reason">Reason</Label>
          <Textarea
            id="deactivation-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
            placeholder="e.g. Office closed for renovation"
            disabled={mutation.isPending}
          />
          {reasonError && <p className="text-xs text-destructive">{reasonError}</p>}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={mutation.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={mutation.isPending || trimmed.length < 5}
            onClick={handleConfirm}
          >
            {mutation.isPending ? "Deactivating..." : "Deactivate branch"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
