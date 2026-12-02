"use client";

import { Building2 } from "lucide-react";

import { Sheet, SheetContent } from "@/components/ui/sheet";
import { FormHeading } from "@/components/resuable-components/form-heading";

import { useBranchSheet } from "../store/use-branch-sheet";
import { useCreateBranch } from "../api/use-branch-mutations";
import BranchForm from "./branch-form";
import type { BranchFormValues } from "../schemas/branch-schema";

export default function NewBranchSheet() {
  const isOpen = useBranchSheet((state) => state.isOpen);
  const onClose = useBranchSheet((state) => state.onClose);
  const mutation = useCreateBranch();

  async function handleSubmit(values: BranchFormValues) {
    try {
      await mutation.mutateAsync(values);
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
          title="Create branch"
          badge="Branch"
          description="Add a new office. Staff, leads and records created there will belong to it."
          footer="Only administrators can create branches."
        />

        <BranchForm
          onSubmit={handleSubmit}
          submitLabel="Create branch"
          disabled={mutation.isPending}
          error={mutation.error?.message}
        />
      </SheetContent>
    </Sheet>
  );
}
