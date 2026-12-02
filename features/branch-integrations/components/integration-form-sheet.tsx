"use client";

import * as React from "react";

import {
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

import type {
  IntegrationProvider,
} from "@/prisma/generated/prisma/enums";

import { INTEGRATION_PROVIDERS, PROVIDER_CONFIG, providerLabel } from "../provider-config";

import type {
  BranchIntegrationListItem,
  CreateBranchIntegrationPayload,
  UpdateBranchIntegrationPayload,
} from "../types";

type BranchOption = {
  id: string;
  name: string;
};

type Mode = "create" | "edit" | "view";

type Props = {
  open: boolean;
  mode: Mode;
  integration?: BranchIntegrationListItem | null;
  branches: BranchOption[];
  defaultBranchId: string | null;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (
    values:
      | CreateBranchIntegrationPayload
      | UpdateBranchIntegrationPayload,
  ) => Promise<void>;
};

function isIntegrationProvider(value: unknown): value is IntegrationProvider {
  return INTEGRATION_PROVIDERS.some((provider) => provider === value);
}

export default function IntegrationFormSheet({
  open,
  mode,
  integration,
  branches,
  defaultBranchId,
  isSubmitting,
  onOpenChange,
  onSubmit,
}: Props) {
  const isView = mode === "view";
  const isEdit = mode === "edit";

  // The page remounts this sheet (new `key`) every time it opens, so initial values come
  // straight from props; no reset effect is needed.
  const [provider, setProvider] = React.useState<IntegrationProvider>(
    integration?.provider ?? "META_WHATSAPP",
  );

  const [branchId, setBranchId] = React.useState(
    integration?.branchId ??
      (defaultBranchId && defaultBranchId !== "all" ? defaultBranchId : branches[0]?.id ?? ""),
  );

  const [displayName, setDisplayName] = React.useState(integration?.displayName ?? "");
  const [phoneNumber, setPhoneNumber] = React.useState(integration?.phoneNumber ?? "");
  const [providerEndpointId, setProviderEndpointId] = React.useState(integration?.providerEndpointId ?? "");
  const [providerAccountId, setProviderAccountId] = React.useState(integration?.providerAccountId ?? "");
  const [credential, setCredential] = React.useState("");
  const [showCredential, setShowCredential] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  // Labels and required fields for the chosen provider (same rules the server enforces).
  const config = PROVIDER_CONFIG[provider];
  const endpointLabel = config.endpointId.label;
  const accountLabel = config.accountId.label;
  const credentialLabel = config.credential.label;
  const credentialPlaceholder = config.credential.placeholder;

  const submitLabel = isEdit
    ? "Save changes"
    : "Save integration";

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setFormError(null);

    if (!displayName.trim()) {
      setFormError("Enter an integration name.");
      return;
    }

    if (config.phone && !phoneNumber.trim()) {
      setFormError(`Enter the ${config.phone.label}.`);
      return;
    }

    if (!providerEndpointId.trim()) {
      setFormError(`Enter the ${endpointLabel}.`);
      return;
    }

    if (!isEdit && !branchId) {
      setFormError("Select a branch.");
      return;
    }

    if (!isEdit && !credential.trim()) {
      setFormError(`Enter the ${credentialLabel}.`);
      return;
    }

    if (config.accountId.required && !providerAccountId.trim()) {
      setFormError(`Enter the ${accountLabel}.`);
      return;
    }

    // Lead Ads have no business phone number.
    const phoneValue = config.phone ? phoneNumber.trim() : null;

    try {
      if (isEdit) {
        const values: UpdateBranchIntegrationPayload = {
          displayName: displayName.trim(),
          phoneNumber: phoneValue,
          providerEndpointId: providerEndpointId.trim(),
          providerAccountId: providerAccountId.trim() || null,

          // Empty means preserve the existing encrypted credential.
          ...(credential.trim()
            ? { credentials: { [config.credential.key]: credential.trim() } }
            : {}),
        };

        await onSubmit(values);
      } else {
        const values: CreateBranchIntegrationPayload = {
          branchId,
          provider,
          displayName: displayName.trim(),
          phoneNumber: phoneValue,
          providerEndpointId: providerEndpointId.trim(),
          providerAccountId: providerAccountId.trim() || null,
          credentials: { [config.credential.key]: credential.trim() },
        };

        await onSubmit(values);
      }

      onOpenChange(false);
    } catch {
      // Mutation hooks show the actual API error.
      // Keep the sheet open so the user can correct the form.
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
    >
      <SheetContent
        side="right"
        className="w-full overflow-y-auto sm:max-w-2xl"
      >
        <SheetHeader className="border-b px-6 py-5">
          <SheetTitle>
            {mode === "create"
              ? "Add integration"
              : mode === "edit"
                ? "Edit integration"
                : "Integration details"}
          </SheetTitle>

          <SheetDescription>
            {isView
              ? "Review the saved integration configuration."
              : "Configure the provider connection for a branch."}
          </SheetDescription>
        </SheetHeader>

        {isView && integration ? (
          <div className="space-y-6 px-6 py-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-lg font-semibold">
                  {integration.displayName}
                </p>

                <p className="mt-1 text-sm text-muted-foreground">
                  {providerLabel(integration.provider)}
                </p>
              </div>

              <Badge
                variant={
                  integration.isActive
                    ? "success"
                    : "neutral"
                }
              >
                {integration.isActive
                  ? "Active"
                  : "Inactive"}
              </Badge>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Detail
                label="Branch"
                value={integration.branch.name}
              />

              {PROVIDER_CONFIG[integration.provider].phone && (
                <Detail
                  label={PROVIDER_CONFIG[integration.provider].phone?.label ?? "Phone number"}
                  value={integration.phoneNumber ?? "—"}
                />
              )}

              <Detail
                label={PROVIDER_CONFIG[integration.provider].endpointId.label}
                value={integration.providerEndpointId}
                mono
              />

              <Detail
                label={PROVIDER_CONFIG[integration.provider].accountId.label}
                value={integration.providerAccountId ?? "—"}
                mono
              />

              <Detail
                label="Credentials"
                value={
                  integration.hasCredentials
                    ? "Configured — encrypted"
                    : "Not configured"
                }
              />

              <Detail
                label="Created"
                value={new Date(
                  integration.createdAt,
                ).toLocaleString()}
              />

              <Detail
                label="Last updated"
                value={new Date(
                  integration.updatedAt,
                ).toLocaleString()}
              />
            </div>

            <div className="rounded-lg border bg-muted/30 p-4">
              <div className="flex items-center gap-2 text-sm font-medium">
                <KeyRound className="size-4" />
                Credential security
              </div>

              <p className="mt-2 text-sm text-muted-foreground">
                Provider credentials are encrypted on the server.
                Their actual values are never returned to this page.
              </p>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="flex flex-1 flex-col"
          >
            <div className="space-y-6 px-6 py-5">
              {mode === "create" && (
                <>
                  <Field label="Provider">
                    <Select
                      value={provider}
                      onValueChange={(value) => {
                        if (isIntegrationProvider(value)) {
                          setProvider(value);
                          setPhoneNumber("");
                          setProviderEndpointId("");
                          setProviderAccountId("");
                          setCredential("");
                        }
                      }}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select provider">
                          {(value: string) => (isIntegrationProvider(value) ? providerLabel(value) : value)}
                        </SelectValue>
                      </SelectTrigger>

                      <SelectContent>
                        {INTEGRATION_PROVIDERS.map((item) => (
                          <SelectItem key={item} value={item}>
                            {providerLabel(item)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field label="Branch">
                    <Select
                      value={branchId}
                      onValueChange={(value) =>
                        setBranchId(value ?? "")
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select branch" />
                      </SelectTrigger>

                      <SelectContent>
                        {branches.map((branch) => (
                          <SelectItem
                            key={branch.id}
                            value={branch.id}
                          >
                            {branch.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </>
              )}

              {isEdit && integration && (
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-sm font-medium">
                    {providerLabel(integration.provider)}
                  </p>

                  <p className="mt-1 text-xs text-muted-foreground">
                    Provider type and branch cannot be changed.
                    Create a new configuration if you need a different provider.
                  </p>
                </div>
              )}

              <Field label="Integration name">
                <Input
                  value={displayName}
                  onChange={(event) =>
                    setDisplayName(event.target.value)
                  }
                  placeholder={config.namePlaceholder}
                  disabled={isView || isSubmitting}
                />
              </Field>

              {/* Lead Ads have no business phone; they are identified by the Form ID. */}
              {config.phone && (
                <Field label={config.phone.label}>
                  <Input
                    value={phoneNumber}
                    onChange={(event) =>
                      setPhoneNumber(event.target.value)
                    }
                    placeholder="+91 98765 43210"
                    disabled={isView || isSubmitting}
                  />
                </Field>
              )}

              <Field label={endpointLabel} description={config.endpointId.help}>
                <Input
                  value={providerEndpointId}
                  onChange={(event) =>
                    setProviderEndpointId(
                      event.target.value,
                    )
                  }
                  placeholder={config.endpointId.placeholder}
                  disabled={isView || isSubmitting}
                />
              </Field>

              <Field label={accountLabel}>
                <Input
                  value={providerAccountId}
                  onChange={(event) =>
                    setProviderAccountId(
                      event.target.value,
                    )
                  }
                  placeholder={config.accountId.placeholder}
                  disabled={isView || isSubmitting}
                />
              </Field>

              <Field
                label={credentialLabel}
                description={
                  isEdit
                    ? "Leave blank to keep the existing credential. Enter a new value only when rotating it."
                    : "This value will be encrypted before it is saved."
                }
              >
                <div className="relative">
                  <Input
                    type={
                      showCredential
                        ? "text"
                        : "password"
                    }
                    autoComplete="new-password"
                    value={credential}
                    onChange={(event) =>
                      setCredential(event.target.value)
                    }
                    placeholder={
                      isEdit
                        ? "Leave blank to keep existing credential"
                        : credentialPlaceholder
                    }
                    disabled={isSubmitting}
                    className="pr-11"
                  />

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-1 top-0.5"
                    onClick={() =>
                      setShowCredential((value) => !value)
                    }
                    aria-label={
                      showCredential
                        ? "Hide credential"
                        : "Show credential"
                    }
                  >
                    {showCredential ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </Button>
                </div>
              </Field>

              <div className="rounded-lg border bg-muted/30 p-4">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <KeyRound className="size-4" />
                  Secure credential storage
                </div>

                <p className="mt-2 text-sm text-muted-foreground">
                  Credentials are encrypted before database storage.
                  They are not displayed again after saving.
                </p>
              </div>

              {formError && (
                <p
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {formError}
                </p>
              )}
            </div>

            <SheetFooter className="border-t px-6 py-4 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>

              <Button
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting && (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                )}

                {submitLabel}
              </Button>
            </SheetFooter>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Field({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  const id = React.useId();

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>

      {React.isValidElement(children)
        ? React.cloneElement(
            children as React.ReactElement<{
              id?: string;
            }>,
            { id },
          )
        : children}

      {description && (
        <p className="text-xs text-muted-foreground">
          {description}
        </p>
      )}
    </div>
  );
}

function Detail({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>

      <p
        className={
          mono
            ? "break-all font-mono text-sm"
            : "break-words text-sm"
        }
      >
        {value}
      </p>
    </div>
  );
}