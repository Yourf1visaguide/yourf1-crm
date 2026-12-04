"use client";

import * as React from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import Field from "@/components/resuable-components/form-field";
import FormSubHeading from "@/components/resuable-components/form-subheading";
import { FileUpload, type UploadedFile } from "@/components/resuable-components/file-upload";

import { INDIAN_STATES, gstStateCodeFor } from "../constants/indian-states";
import {
  EMPTY_BRANCH_FORM,
  branchFormSchema,
  financialYearLabel,
  type BranchFormValues,
} from "../schemas/branch-schema";

const selectClassName = "h-9 w-full rounded-md border bg-background px-3 text-sm";

type BranchFormProps = {
  defaultValues?: BranchFormValues;
  /** Current letterhead when editing. */
  initialLetterhead?: UploadedFile | null;
  onSubmit: (values: BranchFormValues) => Promise<void>;
  submitLabel: string;
  disabled?: boolean;
  error?: string;
  /** Extra section shown after the invoice details (e.g. settings source when creating). */
  extra?: React.ReactNode;
};

export default function BranchForm({
  defaultValues = EMPTY_BRANCH_FORM,
  initialLetterhead = null,
  onSubmit,
  submitLabel,
  disabled = false,
  error,
  extra,
}: BranchFormProps) {
  const form = useForm<BranchFormValues>({
    resolver: zodResolver(branchFormSchema),
    defaultValues,
  });

  const {
    register,
    handleSubmit,
    setValue,
    control,
    reset,
    formState: { errors, isSubmitting },
  } = form;

  const [letterhead, setLetterhead] = React.useState<UploadedFile[]>(
    initialLetterhead ? [initialLetterhead] : [],
  );
  const [isUploading, setIsUploading] = React.useState(false);

  const isDisabled = disabled || isSubmitting;

  // useWatch (not watch) so the React Compiler can still optimise this form.
  const state = useWatch({ control, name: "state" });
  const invoicePrefix = useWatch({ control, name: "invoicePrefix" });
  const stateCode = gstStateCodeFor(state);

  // Keep a stored state that is not in the list selectable (older free-text values).
  const stateOptions = React.useMemo(() => {
    const names: string[] = INDIAN_STATES.map((item) => item.name);
    return state && !gstStateCodeFor(state) ? [state, ...names] : names;
  }, [state]);

  function handleLetterheadChange(files: UploadedFile[]) {
    setLetterhead(files);
    setValue("letterheadFileId", files[0]?.id ?? null, { shouldDirty: true });
  }

  function handleReset() {
    reset(defaultValues);
    setLetterhead(initialLetterhead ? [initialLetterhead] : []);
  }

  const fieldError = (name: keyof BranchFormValues) => errors[name]?.message;
  const prefixPreview = `${(invoicePrefix || "ABC").toUpperCase()}/${financialYearLabel()}/00001`;

  return (
    <form
      onSubmit={handleSubmit(async (values) => {
        await onSubmit(values);
      })}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 space-y-7 overflow-y-auto px-6 py-6">
        {/* Branch details */}
        <section className="space-y-4">
          <FormSubHeading title="Branch details" description="Name, code and contact details of the office." />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Branch name" error={fieldError("name")}>
              <Input placeholder="e.g. Jalandhar" disabled={isDisabled} {...register("name")} />
            </Field>

            <Field label="Branch code" error={fieldError("branchCode")}>
              <Input placeholder="e.g. F1-JAL" className="uppercase" disabled={isDisabled} {...register("branchCode")} />
            </Field>

            <Field label="Phone (optional)" error={fieldError("phone")}>
              <Input type="tel" placeholder="+91 98765 43210" disabled={isDisabled} {...register("phone")} />
            </Field>

            <Field label="Email (optional)" error={fieldError("email")}>
              <Input type="email" placeholder="branch@company.com" disabled={isDisabled} {...register("email")} />
            </Field>
          </div>
        </section>

        <Separator />

        {/* Address */}
        <section className="space-y-4">
          <FormSubHeading title="Address" description="Printed on invoices and letterheads." />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Address line 1" error={fieldError("addressLine1")}>
              <Input placeholder="Building, street" disabled={isDisabled} {...register("addressLine1")} />
            </Field>

            <Field label="Address line 2 (optional)" error={fieldError("addressLine2")}>
              <Input placeholder="Area, landmark" disabled={isDisabled} {...register("addressLine2")} />
            </Field>

            <Field label="City" error={fieldError("city")}>
              <Input placeholder="e.g. Jalandhar" disabled={isDisabled} {...register("city")} />
            </Field>

            <Field label="State" error={fieldError("state")}>
              <select className={selectClassName} disabled={isDisabled} {...register("state")}>
                <option value="">Select state</option>
                {stateOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="PIN code" error={fieldError("postalCode")}>
              <Input inputMode="numeric" maxLength={6} placeholder="144001" disabled={isDisabled} {...register("postalCode")} />
            </Field>
          </div>
        </section>

        <Separator />

        {/* Invoice details */}
        <section className="space-y-4">
          <FormSubHeading title="Invoice details" description="Used when this branch prints GST invoices." />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Field label="GSTIN (optional)" error={fieldError("gstin")}>
                <Input
                  placeholder={stateCode ? `${stateCode}ABCDE1234F1Z5` : "15-character GSTIN"}
                  maxLength={15}
                  className="uppercase"
                  disabled={isDisabled}
                  {...register("gstin")}
                />
              </Field>
              {!fieldError("gstin") && (
                <p className="text-xs text-muted-foreground">
                  {stateCode ? `Must start with ${stateCode} (${state}).` : "Select the state first; the first 2 digits must match it."}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Field label="Invoice prefix (optional)" error={fieldError("invoicePrefix")}>
                <Input placeholder="e.g. JAL" maxLength={4} className="uppercase" disabled={isDisabled} {...register("invoicePrefix")} />
              </Field>
              {!fieldError("invoicePrefix") && (
                <p className="text-xs text-muted-foreground">
                  Unique per branch. Invoice numbers will look like <span className="font-mono">{prefixPreview}</span>
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">Letterhead (optional)</p>
            <p className="text-xs text-muted-foreground">
              Header image printed on this branch&apos;s invoices. Only signed-in users can view it.
            </p>
            <FileUpload
              purpose="BRANCH_LETTERHEAD"
              value={letterhead}
              onChange={handleLetterheadChange}
              onUploadingChange={setIsUploading}
              disabled={isDisabled}
            />
          </div>
        </section>

        {extra && (
          <>
            <Separator />
            {extra}
          </>
        )}

        {error && (
          <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            {error}
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-3 border-t px-6 py-4">
        <Button type="button" variant="outline" disabled={isDisabled} onClick={handleReset}>
          Reset
        </Button>

        <Button type="submit" disabled={isDisabled || isUploading}>
          {isUploading ? "Waiting for upload..." : isDisabled ? "Saving..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
