"use client";

import React from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import {
  DEPARTMENT,
  EmploymentStatus,
  ROLES,
} from "@/prisma/generated/prisma/enums";

import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  editEmployeeFormSchema,
  EditEmployeeFormValues,
} from "@/features/users/schemas/user-schema";
import { todayLocalDate } from "@/lib/utils";
import Field from "@/components/resuable-components/form-field";
import FormSubHeading from "@/components/resuable-components/form-subheading";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { getAllBranches } from "@/features/branches/api/get-branches";
import { hasPermission } from "@/lib/auth/has-permission-client";
import { usePermission } from "@/hooks/use-permission";

const inputClassName = "w-full";

type UserFormProps = {
  onSubmit: (values: EditEmployeeFormValues) => Promise<void>;
  disabled?: boolean;
  error?: string;
  employee: EditEmployeeFormValues;
};

export default function UserForm({
  employee,
  onSubmit,
  disabled = false,
  error,
}: UserFormProps) {
  const today = todayLocalDate();

  // Only administrators may grant the ADMIN role (also enforced on the server).
  const { data: currentUser } = useCurrentUser();
  const actorIsAdmin = currentUser?.roles.includes(ROLES.ADMIN) ?? false;
  const roleOptions = Object.values(ROLES).filter(
    (role) => actorIsAdmin || role !== ROLES.ADMIN,
  );

  // Changing roles needs EMPLOYEE_ROLE_MANAGE (the API refuses it otherwise); others see them read-only.
  const canManageRoles = usePermission("EMPLOYEE_ROLE_MANAGE");

  // Extra branch access is admin-only (BRANCH_ACCESS_MANAGE); others see it read-only.
  const canManageAccess = currentUser
    ? hasPermission(currentUser.roles, "BRANCH_ACCESS_MANAGE")
    : false;

  // All branches, so existing access to an inactive branch still shows.
  const {
    data: allBranches = [],
    isLoading: isBranchesLoading,
    isError: isBranchesError,
  } = useQuery({
    queryKey: ["branches", "all"],
    queryFn: getAllBranches,
    staleTime: 60 * 1000,
    retry: false,
  });

  const primaryBranch = allBranches.find((branch) => branch.id === employee.branchId);

  // New picks must be active; an inactive branch stays listed only if already assigned.
  const extraBranchOptions = allBranches
    .filter(
      (branch) =>
        branch.id !== employee.branchId &&
        (branch.isActive || employee.additionalBranchIds.includes(branch.id)),
    )
    .map((branch) => ({
      value: branch.id,
      label: `${branch.name} (${branch.branchCode})${branch.isActive ? "" : " · inactive"}`,
    }));

  const form = useForm<EditEmployeeFormValues>({
    resolver: zodResolver(editEmployeeFormSchema),
    defaultValues: {
      email:employee.email ,
      employeeCode: employee.employeeCode,
      name: employee.name,
      department: employee.department,
      roles:employee.roles ,
      designation: employee.designation ?? "",
      joiningDate: employee.joiningDate,
      employmentStatus: employee.employmentStatus,
      branchId: employee.branchId,
      additionalBranchIds: employee.additionalBranchIds,
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = form;

  const isDisabled = disabled || isSubmitting;

  function fieldError(name: keyof EditEmployeeFormValues) {
    return errors[name]?.message;
  }
  const anchor = useComboboxAnchor();
  const branchAnchor = useComboboxAnchor();

  return (
    <form
      onSubmit={handleSubmit(async (values) => {
        await onSubmit(values);
      })}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 space-y-7 overflow-y-auto px-6 py-6">
        {/* Account information */}
        <section className="space-y-4">
          <FormSubHeading title="Account information" description="Login credentials for the employee." />
          

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email address" error={fieldError("email")}>
              <Input
                type="email"
                autoComplete="off"
                placeholder="employee@company.com"
                disabled={isDisabled}
                {...register("email")}
              />
            </Field>

            <Field label="Password" error={fieldError("password")}>
              <Input
                type="password"
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                disabled={isDisabled}
                {...register("password")}
              />
            </Field>
          </div>
        </section>

        <Separator />

        {/* Employee information */}
        <FormSubHeading title="Employee information" description="Employment details and organizational assignment." />
        <section className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold"></h3>
            <p className="text-sm text-muted-foreground">
              
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" error={fieldError("name")}>
              <Input
                placeholder="Employee name"
                disabled={isDisabled}
                {...register("name")}
              />
            </Field>

            <Field label="Employee code" error={fieldError("employeeCode")}>
              <Input
                placeholder="EMP-001"
                disabled={isDisabled}
                {...register("employeeCode")}
              />
            </Field>

            <Field label="Department" error={fieldError("department")}>
              <select
                className={
                  inputClassName +
                  " h-9 rounded-md border bg-background px-3 text-sm"
                }
                disabled={isDisabled}
                {...register("department")}
              >
                {Object.values(DEPARTMENT).map((department) => (
                  <option key={department} value={department}>
                    {department.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </Field>

            <Controller
              name="roles"
              control={form.control}
              defaultValue={[]}
              render={({ field }) => (
                <Field label="Role" error={fieldError("roles")}>
                  <Combobox
                    multiple
                    autoHighlight
                    items={roleOptions}
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={isDisabled || !canManageRoles}
                  >
                    <ComboboxChips ref={anchor} className="w-full">
                      <ComboboxValue>
                        {(values) => (
                          <>
                            {values.map((value: string) => (
                              <ComboboxChip key={value}>{value}</ComboboxChip>
                            ))}

                            <ComboboxChipsInput />
                          </>
                        )}
                      </ComboboxValue>
                    </ComboboxChips>

                    <ComboboxContent anchor={anchor}>
                      <ComboboxEmpty>No items found.</ComboboxEmpty>

                      <ComboboxList>
                        {(item) => (
                          <ComboboxItem key={item} value={item}>
                            {item}
                          </ComboboxItem>
                        )}
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>
                </Field>
              )}
            />

            <Field label="Designation" error={fieldError("designation")}>
              <Input
                placeholder="e.g. Senior Counselor"
                disabled={isDisabled}
                {...register("designation")}
              />
            </Field>

            <Field label="Joining date" error={fieldError("joiningDate")}>
              <Input
                type="date"
                disabled={isDisabled}
                {...register("joiningDate")}
              />
            </Field>

            <Field
              label="Employment status"
              error={fieldError("employmentStatus")}
            >
              <select
                className={
                  inputClassName +
                  " h-9 rounded-md border bg-background px-3 text-sm"
                }
                disabled={isDisabled}
                {...register("employmentStatus")}
              >
                {Object.values(EmploymentStatus).map(
                  (item: string, index: number) => (
                    <option value={item} key={index}>
                      {" "}
                      {item}
                    </option>
                  ),
                )}
              </select>
            </Field>
          </div>
        </section>

        <Separator />

        {/* Branch access */}
        <section className="space-y-4">
          <FormSubHeading
            title="Branch access"
            description="The primary branch is fixed. Extra branches let this employee view and work there too."
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Primary branch">
              <div className="flex h-9 items-center gap-2 rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground">
                <Lock className="size-3.5 shrink-0" />
                <span className="truncate">
                  {primaryBranch
                    ? `${primaryBranch.name} (${primaryBranch.branchCode})`
                    : isBranchesLoading
                      ? "Loading..."
                      : "Not assigned"}
                </span>
              </div>
            </Field>

            <Controller
              name="additionalBranchIds"
              control={form.control}
              render={({ field }) => {
                const selected = allBranches.filter((branch) =>
                  field.value?.includes(branch.id),
                );
                const fieldDisabled =
                  isDisabled || !canManageAccess || isBranchesLoading || isBranchesError;

                return (
                  <Field label="Extra branches" error={fieldError("additionalBranchIds")}>
                    <Combobox
                      multiple
                      autoHighlight
                      items={extraBranchOptions}
                      value={field.value ?? []}
                      onValueChange={field.onChange}
                      disabled={fieldDisabled}
                    >
                      <ComboboxChips ref={branchAnchor} className="w-full">
                        <ComboboxValue>
                          {() => (
                            <>
                              {selected.map((branch) => (
                                <ComboboxChip key={branch.id}>{branch.name}</ComboboxChip>
                              ))}
                              <ComboboxChipsInput
                                placeholder={selected.length ? "" : "No extra branches"}
                                disabled={fieldDisabled}
                              />
                            </>
                          )}
                        </ComboboxValue>
                      </ComboboxChips>

                      <ComboboxContent anchor={branchAnchor}>
                        <ComboboxEmpty>No other branches.</ComboboxEmpty>
                        <ComboboxList>
                          {(item) => (
                            <ComboboxItem key={item.value} value={item.value}>
                              {item.label}
                            </ComboboxItem>
                          )}
                        </ComboboxList>
                      </ComboboxContent>
                    </Combobox>

                    <p className="text-xs text-muted-foreground">
                      {canManageAccess
                        ? "Records they create stay in the branch where they were created."
                        : "Only an administrator can change branch access."}
                    </p>
                  </Field>
                );
              }}
            />
          </div>

          {isBranchesError && (
            <p className="text-sm text-destructive">Unable to load branches. Please refresh and try again.</p>
          )}
        </section>

        <Separator />
        
        {error && (
          <div
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          >
            {error}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-3 border-t px-6 py-4">
        <Button
          type="button"
          variant="outline"
          disabled={isDisabled}
          onClick={() => form.reset()}
        >
          Reset
        </Button>

        <Button type="submit" disabled={isDisabled}>
          {isDisabled ? "Updating employee..." : "Update employee"}
        </Button>
      </div>
    </form>
  );
}


