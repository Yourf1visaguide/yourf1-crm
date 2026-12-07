"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, BellRing, FileCheck2, ListPlus, Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";

import { FormDialog } from "@/components/resuable-components/form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { VISA_TYPES } from "@/features/applications/visa-types";
import { cn } from "@/lib/utils";
import type { ApplicationType } from "@/prisma/generated/prisma/enums";
import { useConfirmDialogStore } from "@/store/confirm-dialog-store";

import {
  useCreateDocumentRequirement,
  useDeleteDocumentRequirement,
  useDocumentList,
  useLoadStartingList,
  useReorderDocumentRequirements,
  useUpdateDocumentRequirement,
} from "../api/use-document-list-settings";
import { requirementInputSchema, type RequirementItem } from "../schemas";

const TYPES: ApplicationType[] = ["STUDY", "TOURIST"];

/**
 * Settings → Documents (Admin): the documents asked for each visa type. New checklists copy this
 * list; "Alert when missing" items are chased (period in Settings → General → Documents).
 */
export function DocumentListSettings() {
  const list = useDocumentList();
  const [type, setType] = React.useState<ApplicationType>("STUDY");
  const [editing, setEditing] = React.useState<RequirementItem | "new" | null>(null);
  const loadStarting = useLoadStartingList();
  const reorder = useReorderDocumentRequirements();

  if (list.isPending) {
    return (
      <div className="flex justify-center rounded-2xl border border-border/80 bg-card p-12 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (list.isError) return <div className="rounded-2xl border border-border/80 bg-card p-8 text-center text-sm text-muted-foreground">{list.error.message}</div>;

  const items = list.data.items.filter((item) => item.applicationType === type);
  const suggested = list.data.startingListMissing[type];
  const counts = (value: ApplicationType) => list.data.items.filter((item) => item.applicationType === value).length;

  function move(index: number, by: -1 | 1) {
    const ids = items.map((item) => item.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    reorder.mutate({ applicationType: type, ids });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Visa type" className="inline-flex rounded-xl border border-border/80 bg-muted/40 p-1">
          {TYPES.map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={type === value}
              onClick={() => setType(value)}
              className={cn(
                "rounded-lg px-3.5 py-1.5 text-sm transition-colors",
                type === value ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {VISA_TYPES[value].label} <span className="ml-1 text-xs text-muted-foreground">{counts(value)}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {suggested > 0 && items.length > 0 && (
            <Button variant="outline" disabled={loadStarting.isPending} onClick={() => loadStarting.mutate(type)}>
              {loadStarting.isPending ? <Loader2 className="size-4 animate-spin" /> : <ListPlus className="size-4" />} Add suggested ({suggested})
            </Button>
          )}
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" /> Add document
          </Button>
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
            <span className="flex size-11 items-center justify-center rounded-xl border border-border/80 text-muted-foreground">
              <FileCheck2 className="size-5" strokeWidth={1.75} />
            </span>
            <p className="text-sm font-medium">No documents for {VISA_TYPES[type].label} yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">Start with the suggested list and adjust it, or add your own documents one by one.</p>
            {suggested > 0 && (
              <Button className="mt-2" disabled={loadStarting.isPending} onClick={() => loadStarting.mutate(type)}>
                {loadStarting.isPending ? <Loader2 className="size-4 animate-spin" /> : <ListPlus className="size-4" />} Load suggested list ({suggested})
              </Button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-border/60">
            {items.map((item, index) => (
              <RequirementRow
                key={item.id}
                item={item}
                first={index === 0}
                last={index === items.length - 1}
                moving={reorder.isPending}
                onMove={(by) => move(index, by)}
                onEdit={() => setEditing(item)}
              />
            ))}
          </ul>
        )}
      </section>

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <BellRing className="mt-0.5 size-3.5 shrink-0" />
        Documents with &ldquo;Alert when missing&rdquo; are chased until received: Filing (high priority), Reception and Admin. How often is set in Settings → General →
        Documents. Changes here apply to new checklists; Filing can add new items to existing ones with &ldquo;Add from list&rdquo;.
      </p>

      {editing && <RequirementDialog type={type} item={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function RequirementRow({
  item,
  first,
  last,
  moving,
  onMove,
  onEdit,
}: {
  item: RequirementItem;
  first: boolean;
  last: boolean;
  moving: boolean;
  onMove: (by: -1 | 1) => void;
  onEdit: () => void;
}) {
  const update = useUpdateDocumentRequirement();
  const remove = useDeleteDocumentRequirement();
  const openConfirm = useConfirmDialogStore((state) => state.openConfirm);

  return (
    <li className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 sm:px-6", !item.isActive && "bg-muted/30")}>
      <div className="flex flex-col">
        <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={first || moving} onClick={() => onMove(-1)}>
          <ArrowUp className="size-3.5" />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={last || moving} onClick={() => onMove(1)}>
          <ArrowDown className="size-3.5" />
        </Button>
      </div>
      <div className="min-w-0 flex-1 basis-56">
        <p className={cn("text-sm font-medium", !item.isActive && "text-muted-foreground")}>
          {item.name}
          {!item.isActive && (
            <Badge variant="neutral" className="ml-2 align-middle">
              Off
            </Badge>
          )}
        </p>
        {(item.description || item.purpose) && <p className="mt-0.5 text-xs text-muted-foreground">{[item.purpose, item.description].filter(Boolean).join(" · ")}</p>}
        {item.usedBy > 0 && <p className="mt-0.5 text-xs text-muted-foreground">On {item.usedBy} client checklist(s)</p>}
      </div>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <Switch
          size="sm"
          checked={item.alertWhenMissing}
          disabled={update.isPending}
          onCheckedChange={(value) => update.mutate({ id: item.id, values: { alertWhenMissing: value } })}
        />
        Alert when missing
      </label>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <Switch size="sm" checked={item.isActive} disabled={update.isPending} onCheckedChange={(value) => update.mutate({ id: item.id, values: { isActive: value } })} />
        On new checklists
      </label>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${item.name}`} />}>
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem onClick={onEdit}>
            <Pencil className="size-4" /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() =>
              openConfirm({
                title: `Remove "${item.name}"?`,
                description:
                  item.usedBy > 0
                    ? `It is on ${item.usedBy} client checklist(s). They keep it with their files, but it is no longer chased or added to new checklists. To only stop adding it, switch it off instead.`
                    : "It will no longer be added to new checklists.",
                confirmLabel: "Remove",
                variant: "destructive",
                onConfirm: async () => {
                  await remove.mutateAsync(item.id);
                },
              })
            }
          >
            <Trash2 className="size-4" /> Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function RequirementDialog({ type, item, onClose }: { type: ApplicationType; item: RequirementItem | null; onClose: () => void }) {
  const create = useCreateDocumentRequirement();
  const update = useUpdateDocumentRequirement();
  const [name, setName] = React.useState(item?.name ?? "");
  const [description, setDescription] = React.useState(item?.description ?? "");
  const [purpose, setPurpose] = React.useState(item?.purpose ?? "");
  const [alertWhenMissing, setAlert] = React.useState(item?.alertWhenMissing ?? false);
  const [error, setError] = React.useState<string | null>(null);
  const pending = create.isPending || update.isPending;

  function submit() {
    const parsed = requirementInputSchema.safeParse({ name, description, purpose, alertWhenMissing, isActive: item?.isActive ?? true });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Please check the form.");
    if (item) update.mutate({ id: item.id, values: parsed.data }, { onSuccess: onClose });
    else create.mutate({ ...parsed.data, applicationType: type }, { onSuccess: onClose });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={item ? "Edit document" : `Add document · ${VISA_TYPES[type].label}`}
      description={item ? "Existing client checklists keep the name they were created with." : "It is added to new checklists of this visa type."}
      icon={<FileCheck2 className="size-5" />}
      submitLabel={item ? "Save" : "Add document"}
      pending={pending}
      onSubmit={submit}
    >
      <div className="space-y-2">
        <Label htmlFor="requirement-name">Document name *</Label>
        <Input id="requirement-name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="e.g. Birth certificate" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="requirement-description">What exactly (optional)</Label>
        <Textarea id="requirement-description" value={description} maxLength={300} rows={2} onChange={(event) => setDescription(event.target.value)} placeholder="e.g. All pages, self-attested" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="requirement-purpose">Needed for (optional)</Label>
        <Input id="requirement-purpose" value={purpose} maxLength={120} onChange={(event) => setPurpose(event.target.value)} placeholder="e.g. Visa file, University application" />
      </div>
      <label className="flex items-start gap-3 rounded-xl border border-border/80 p-3">
        <Switch checked={alertWhenMissing} onCheckedChange={setAlert} className="mt-0.5" />
        <span>
          <span className="block text-sm font-medium">Alert when missing</span>
          <span className="block text-xs text-muted-foreground">Filing, Reception and Admin are reminded until it is received.</span>
        </span>
      </label>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </FormDialog>
  );
}
