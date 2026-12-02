"use client";

import { Eye, MoreVertical, Pencil, Power, PowerOff, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { useBranchWriteGuard } from "@/hooks/use-branch-write-guard";
import { Can } from "@/components/auth/can";

import { useBranchSheet } from "../store/use-branch-sheet";
import { useSetBranchStatus } from "../api/use-branch-mutations";
import type { BranchListItem } from "../types";

export default function BranchActions({ branch }: { branch: BranchListItem }) {
  const onOpen = useBranchSheet((state) => state.onOpen);
  const { openConfirm } = useConfirmDialog();
  const { guard } = useBranchWriteGuard();
  const setStatus = useSetBranchStatus();

  function handleActivate() {
    openConfirm({
      title: `Activate ${branch.name}?`,
      description:
        "Staff whose primary branch is this one can sign in again, and the branch's data becomes editable.",
      confirmLabel: "Activate branch",
      onConfirm: async () => {
        await setStatus.mutateAsync({ branchId: branch.id, input: { active: true } });
      },
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" className="size-8 p-0" />}>
        <span className="sr-only">Open branch actions</span>
        <MoreVertical className="size-4" />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-52 rounded-xl border border-border/60 bg-popover p-1.5 shadow-lg shadow-black/5"
      >
        <DropdownMenuGroup>
          <DropdownMenuItem className="gap-2.5 rounded-lg px-2.5 py-2" onClick={() => onOpen("view", branch)}>
            <Eye className="size-4 text-muted-foreground" />
            <span>View branch</span>
          </DropdownMenuItem>

          {/* Inactive branches are read-only: the guard explains instead of opening the form. */}
          <Can anyOf="BRANCH_UPDATE">
            <DropdownMenuItem
              className="gap-2.5 rounded-lg px-2.5 py-2"
              onClick={() => guard(() => onOpen("edit", branch), branch.id)}
            >
              <Pencil className="size-4 text-muted-foreground" />
              <span>Edit branch</span>
            </DropdownMenuItem>
          </Can>
        </DropdownMenuGroup>

        <DropdownMenuSeparator className="my-1.5" />

        <Can anyOf="BRANCH_DEACTIVATE">
        {branch.isActive ? (
          <DropdownMenuItem
            className="gap-2.5 rounded-lg px-2.5 py-2 text-destructive focus:bg-destructive/10 focus:text-destructive"
            onClick={() => onOpen("deactivate", branch)}
          >
            <PowerOff className="size-4" />
            <span>Deactivate branch</span>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem className="gap-2.5 rounded-lg px-2.5 py-2" onClick={handleActivate}>
            <Power className="size-4 text-emerald-600" />
            <span>Activate branch</span>
          </DropdownMenuItem>
        )}
        </Can>

        {/* The dialog checks live counts; only empty branches can actually be deleted. */}
        <Can anyOf="BRANCH_DELETE">
          <DropdownMenuItem
            className="gap-2.5 rounded-lg px-2.5 py-2 text-destructive focus:bg-destructive/10 focus:text-destructive"
            onClick={() => onOpen("delete", branch)}
          >
            <Trash2 className="size-4" />
            <span>Delete branch</span>
          </DropdownMenuItem>
        </Can>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
