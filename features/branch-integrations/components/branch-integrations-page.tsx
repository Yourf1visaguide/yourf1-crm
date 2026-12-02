"use client";

import * as React from "react";
import Link from "next/link";
import { Activity } from "lucide-react";

import  Container  from "@/components/resuable-components/container";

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

import { DataTableSkeleton } from "@/features/users/components/data-table-skelton";

import { useBranchContext } from "@/providers/branch-provider";
import { useBranchWriteGuard } from "@/hooks/use-branch-write-guard";

import {
  useCreateBranchIntegration,
  useDeleteBranchIntegration,
  useUpdateBranchIntegration,
} from "../api/use-branch-integrations";

import IntegrationsTable from "./integrations-table";
import IntegrationFormSheet from "./integration-form-sheet";
import { INTEGRATION_PROVIDERS, providerLabel } from "../provider-config";

import type {
  BranchIntegrationListItem,
  CreateBranchIntegrationPayload,
  UpdateBranchIntegrationPayload,
} from "../types";

type SheetMode = "create" | "edit" | "view";

export default function BranchIntegrationsPage() {
  // The form only offers active branches; inactive ones are read-only.
  const {
    branches,
    activeBranches,
    selectedBranchId,
    isReady,
    isLoading: isBranchLoading,
  } = useBranchContext();

  const { guard } = useBranchWriteGuard();

  const createMutation = useCreateBranchIntegration();
  const updateMutation = useUpdateBranchIntegration();
  const deleteMutation = useDeleteBranchIntegration();

  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [sheetMode, setSheetMode] =
    React.useState<SheetMode>("create");

  const [selectedIntegration, setSelectedIntegration] =
    React.useState<BranchIntegrationListItem | null>(null);

  const [deleteTarget, setDeleteTarget] =
    React.useState<BranchIntegrationListItem | null>(null);

  // New key per opening: the form remounts and starts from fresh values (no reset effect).
  const [formSession, setFormSession] = React.useState(0);

  function openCreate() {
    guard(() => {
      setSelectedIntegration(null);
      setSheetMode("create");
      setFormSession((value) => value + 1);
      setSheetOpen(true);
    });
  }

  function openEdit(integration: BranchIntegrationListItem) {
    guard(() => {
      setSelectedIntegration(integration);
      setSheetMode("edit");
      setFormSession((value) => value + 1);
      setSheetOpen(true);
    }, integration.branchId);
  }

  function openDelete(integration: BranchIntegrationListItem) {
    guard(() => setDeleteTarget(integration), integration.branchId);
  }

  function openView(integration: BranchIntegrationListItem) {
    setSelectedIntegration(integration);
    setSheetMode("view");
    setFormSession((value) => value + 1);
    setSheetOpen(true);
  }

  async function handleSubmit(
    values:
      | CreateBranchIntegrationPayload
      | UpdateBranchIntegrationPayload,
  ) {
    if (
      sheetMode === "edit" &&
      selectedIntegration
    ) {
      await updateMutation.mutateAsync({
        id: selectedIntegration.id,
        data: values as UpdateBranchIntegrationPayload,
      });

      return;
    }

    await createMutation.mutateAsync(
      values as CreateBranchIntegrationPayload,
    );
  }

  function handleToggle(
    integration: BranchIntegrationListItem,
  ) {
    guard(() => updateMutation.mutate({
      id: integration.id,
      data: {
        isActive: !integration.isActive,
      },
    }), integration.branchId);
  }

  async function handleDelete() {
    if (!deleteTarget) return;

    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch {
      // Mutation hook displays the API error.
    }
  }

  const isSubmitting =
    createMutation.isPending ||
    updateMutation.isPending;

  if (!isReady || isBranchLoading) {
    return (
      <Container>
        <DataTableSkeleton columns={6} />
      </Container>
    );
  }

  if (!selectedBranchId) {
    return (
      <Container>
        <div className="py-16 text-center">
          <h2 className="font-semibold">
            Branch context unavailable
          </h2>

          <p className="mt-2 text-sm text-muted-foreground">
            Select a branch before managing integrations.
          </p>
        </div>
      </Container>
    );
  }

  return (
    <>
      <Container>
        <div className="mb-7">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">
              Integrations
            </h1>

            {/* Admin log of everything providers sent (page itself is admin-only). */}
            <Link
              href="/settings/integrations/events"
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm hover:bg-muted/50"
            >
              <Activity className="size-4" />
              Inbound events
            </Link>
          </div>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Manage external provider connections for your branches.
            Add, update, activate, or remove integration configurations
            from one place.
          </p>
        </div>

        <div className="mb-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border bg-card p-4">
            <p className="text-sm text-muted-foreground">
              Available providers
            </p>

            <p className="mt-1 text-2xl font-semibold">
              {INTEGRATION_PROVIDERS.length}
            </p>

            <p className="mt-1 text-xs text-muted-foreground">
              {INTEGRATION_PROVIDERS.map(providerLabel).join(", ")}
            </p>
          </div>

          <div className="rounded-lg border bg-card p-4">
            <p className="text-sm text-muted-foreground">
              Selected scope
            </p>

            <p className="mt-1 text-lg font-semibold">
              {selectedBranchId === "all"
                ? "All permitted branches"
                : branches.find(
                    (branch) =>
                      branch.id === selectedBranchId,
                  )?.name ?? "Selected branch"}
            </p>

            <p className="mt-1 text-xs text-muted-foreground">
              Controlled by the global branch selector
            </p>
          </div>
        </div>

        <IntegrationsTable
          branchId={selectedBranchId}
          onAdd={openCreate}
          onView={openView}
          onEdit={openEdit}
          onDelete={openDelete}
          onToggle={handleToggle}
        />
      </Container>

      <IntegrationFormSheet
        key={formSession}
        open={sheetOpen}
        mode={sheetMode}
        integration={selectedIntegration}
        branches={activeBranches}
        defaultBranchId={selectedBranchId}
        isSubmitting={isSubmitting}
        onOpenChange={setSheetOpen}
        onSubmit={handleSubmit}
      />

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) {
            setDeleteTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete integration?
            </AlertDialogTitle>

            <AlertDialogDescription>
              This will permanently delete the saved configuration
              for{" "}
              <strong>
                {deleteTarget?.displayName}
              </strong>
              . This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={deleteMutation.isPending}
            >
              Cancel
            </AlertDialogCancel>

            <AlertDialogAction
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={handleDelete}
            >
              {deleteMutation.isPending
                ? "Deleting..."
                : "Delete integration"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}