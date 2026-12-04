"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2 } from "lucide-react";

import { Sheet, SheetContent } from "@/components/ui/sheet";
import { FormHeading } from "@/components/resuable-components/form-heading";
import FormSubHeading from "@/components/resuable-components/form-subheading";

import { useBranchSheet } from "../store/use-branch-sheet";
import { useCreateBranch } from "../api/use-branch-mutations";
import { branchKeys } from "../api/branch-keys";
import { getAllBranches } from "../api/get-branches";
import BranchForm from "./branch-form";
import type { BranchFormValues } from "../schemas/branch-schema";

const selectClassName = "h-9 w-full rounded-md border bg-background px-3 text-sm";

export default function NewBranchSheet() {
  const isOpen = useBranchSheet((state) => state.isOpen);
  const onClose = useBranchSheet((state) => state.onClose);
  const mutation = useCreateBranch();
  // "" = company defaults; otherwise the branch whose own settings are copied.
  const [settingsFrom, setSettingsFrom] = React.useState("");

  async function handleSubmit(values: BranchFormValues) {
    try {
      await mutation.mutateAsync({ values, settingsFrom: settingsFrom || null });
      setSettingsFrom("");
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
          extra={<SettingsSource value={settingsFrom} onChange={setSettingsFrom} disabled={mutation.isPending} />}
        />
      </SheetContent>
    </Sheet>
  );
}

/** Where the new branch's settings (office hours, call alerts, fees...) come from. */
function SettingsSource({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) {
  const branches = useQuery({ queryKey: [...branchKeys.all, "options", "all"], queryFn: getAllBranches, retry: false });

  return (
    <section className="space-y-4">
      <FormSubHeading title="Settings" description="Office hours, call alerts, fees and commissions for this branch." />
      <div className="space-y-1.5">
        <label htmlFor="branch-settings-from" className="text-sm font-medium">
          Start with
        </label>
        <select id="branch-settings-from" className={selectClassName} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
          <option value="">Company defaults (recommended)</option>
          {(branches.data ?? []).map((branch) => (
            <option key={branch.id} value={branch.id}>
              Copy settings from {branch.name}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
          {value
            ? "Copies the values that branch has changed. Everything else follows the company defaults."
            : "The branch follows the company defaults. You can change any value later in Settings → General."}
        </p>
      </div>
    </section>
  );
}
