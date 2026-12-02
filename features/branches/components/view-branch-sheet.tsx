"use client";

import Image from "next/image";
import { format } from "date-fns";
import { AlertTriangle, Building2, Lock } from "lucide-react";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { useBranchSheet } from "../store/use-branch-sheet";
import { useBranch } from "../api/use-branch";
import BranchStatusBadge from "./branch-status-badge";

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 py-2">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-right text-sm font-medium text-foreground">{value || "—"}</span>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <Card size="sm">
      <CardContent>
        <p className="text-xl font-semibold tabular-nums">{value.toLocaleString()}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}

export default function ViewBranchSheet() {
  const isOpen = useBranchSheet((state) => state.isOpen);
  const onClose = useBranchSheet((state) => state.onClose);
  const branchId = useBranchSheet((state) => state.branch?.id ?? null);

  const { data: branch, isPending, isError } = useBranch(branchId);

  const address = branch
    ? [branch.addressLine1, branch.addressLine2, branch.city, branch.state, branch.postalCode].filter(Boolean).join(", ")
    : "";

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 overflow-hidden border-l border-border/70 bg-background p-0 sm:max-w-2xl"
      >
        <SheetHeader className="border-b bg-background px-6 py-5">
          <div className="flex items-start gap-3 pr-8">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Building2 className="size-5" />
            </div>
            <div className="min-w-0">
              <SheetTitle className="flex items-center gap-2 text-lg">
                {branch?.name ?? "Branch"}
                {branch && <BranchStatusBadge isActive={branch.isActive} />}
              </SheetTitle>
              <SheetDescription className="mt-1">{branch?.branchCode ?? "Loading branch details"}</SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {isPending && (
            <div className="space-y-4 px-6 py-6">
              <div className="h-24 animate-pulse rounded-xl bg-muted" />
              <div className="h-48 animate-pulse rounded-xl bg-muted" />
            </div>
          )}

          {isError && (
            <div className="flex min-h-[320px] items-center justify-center px-6 text-center text-sm text-muted-foreground">
              <div>
                <AlertTriangle className="mx-auto mb-3 size-5 text-destructive" />
                We couldn&apos;t load this branch. Close the panel and try again.
              </div>
            </div>
          )}

          {branch && (
            <div className="space-y-6 px-6 py-6">
              {!branch.isActive && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
                  <Lock className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-1">
                    <p className="font-medium">Inactive (read-only)</p>
                    <p className="text-muted-foreground">
                      Deactivated{branch.deactivatedAt ? ` on ${format(new Date(branch.deactivatedAt), "dd MMM yyyy, hh:mm a")}` : ""}
                      {branch.deactivatedBy ? ` by ${branch.deactivatedBy.name}` : ""}.
                    </p>
                    {branch.deactivationReason && <p className="text-muted-foreground">Reason: {branch.deactivationReason}</p>}
                  </div>
                </div>
              )}

              <section className="grid grid-cols-3 gap-3">
                <StatCard label="Active staff" value={branch.activeStaff} />
                <StatCard label="Leads" value={branch.leads} />
                <StatCard label="Clients" value={branch.clients} />
              </section>

              <Card>
                <CardHeader>
                  <CardTitle>Contact &amp; address</CardTitle>
                </CardHeader>
                <CardContent className="divide-y">
                  <DetailRow label="Phone" value={branch.phone} />
                  <DetailRow label="Email" value={branch.email} />
                  <DetailRow label="Address" value={address} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Invoice details</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="divide-y">
                    <DetailRow label="GSTIN" value={branch.gstin && <span className="font-mono">{branch.gstin}</span>} />
                    <DetailRow label="Invoice prefix" value={branch.invoicePrefix && <span className="font-mono">{branch.invoicePrefix}</span>} />
                  </div>

                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">Letterhead</p>
                    {branch.letterhead ? (
                      <a href={branch.letterhead.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border bg-muted">
                        {/* Authenticated route: skip the image optimizer. */}
                        <Image
                          src={branch.letterhead.url}
                          alt={`${branch.name} letterhead`}
                          width={800}
                          height={200}
                          unoptimized
                          className="h-auto w-full object-contain"
                        />
                      </a>
                    ) : (
                      <p className="text-sm">—</p>
                    )}
                  </div>
                </CardContent>
              </Card>

              <p className="text-xs text-muted-foreground">
                Created {format(new Date(branch.createdAt), "dd MMM yyyy")} · Last updated{" "}
                {format(new Date(branch.updatedAt), "dd MMM yyyy, hh:mm a")}
              </p>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
