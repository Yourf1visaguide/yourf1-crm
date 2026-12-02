"use client";

import { AlertTriangle, Building2 } from "lucide-react";

import { Sheet, SheetContent } from "@/components/ui/sheet";
import { FormHeading } from "@/components/resuable-components/form-heading";

import { useBranchSheet } from "../store/use-branch-sheet";
import { useBranch } from "../api/use-branch";
import { useUpdateBranch } from "../api/use-branch-mutations";
import BranchForm from "./branch-form";
import type { BranchFormValues } from "../schemas/branch-schema";
import type { BranchDetail } from "../types";

function toFormValues(branch: BranchDetail): BranchFormValues {
  return {
    name: branch.name,
    branchCode: branch.branchCode,
    phone: branch.phone ?? "",
    email: branch.email ?? "",
    addressLine1: branch.addressLine1 ?? "",
    addressLine2: branch.addressLine2 ?? "",
    city: branch.city ?? "",
    state: branch.state ?? "",
    postalCode: branch.postalCode ?? "",
    gstin: branch.gstin ?? "",
    invoicePrefix: branch.invoicePrefix ?? "",
    letterheadFileId: branch.letterhead?.id ?? null,
  };
}

export default function EditBranchSheet() {
  const isOpen = useBranchSheet((state) => state.isOpen);
  const onClose = useBranchSheet((state) => state.onClose);
  const branchId = useBranchSheet((state) => state.branch?.id ?? null);

  // Fresh details (address, letterhead) every time the sheet opens.
  const { data: branch, isPending, isError } = useBranch(branchId);
  const mutation = useUpdateBranch();

  async function handleSubmit(values: BranchFormValues) {
    if (!branchId) return;
    try {
      await mutation.mutateAsync({ branchId, values });
      onClose();
    } catch {
      // Error is shown inside the form.
    }
  }

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="flex flex-col gap-0 overflow-hidden border-l border-border/70 bg-background p-0 data-[side=right]:max-w-3xl"
      >
        <FormHeading
          icon={<Building2 className="size-5" />}
          title="Edit branch"
          badge={branch?.branchCode ?? "Branch"}
          description="Update the branch's contact, address and invoice details."
          footer="Changes are recorded in the audit log."
        />

        {isPending && (
          <div className="space-y-4 px-6 py-6">
            <div className="h-32 animate-pulse rounded-xl bg-muted" />
            <div className="h-40 animate-pulse rounded-xl bg-muted" />
          </div>
        )}

        {isError && (
          <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-muted-foreground">
            <div>
              <AlertTriangle className="mx-auto mb-3 size-5 text-destructive" />
              We couldn&apos;t load this branch. Close the panel and try again.
            </div>
          </div>
        )}

        {branch && (
          // key: remount the form when another branch is opened.
          <BranchForm
            key={branch.id}
            defaultValues={toFormValues(branch)}
            initialLetterhead={branch.letterhead}
            onSubmit={handleSubmit}
            submitLabel="Save changes"
            disabled={mutation.isPending || !branch.isActive}
            error={
              !branch.isActive
                ? "This branch is inactive. Reactivate it before editing."
                : mutation.error?.message
            }
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
