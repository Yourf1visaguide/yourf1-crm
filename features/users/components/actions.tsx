"use client"
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  CalendarClock,
  Copy,
  MoreVertical,
  Pencil,
  UserRound,
  UserX,
  WalletCards,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useUserSheet } from "@/features/users/store/use-user-sheet";
import { EmployeeListItem } from "../types";
import { ROLES } from "@/prisma/generated/prisma/enums";
import { useBranchWriteGuard } from "@/hooks/use-branch-write-guard";
import { usePermission } from "@/hooks/use-permission";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { useSessionUser } from "@/providers/permission-provider";
import { useDeactivateUsers } from "../api/use-deactivate-users";

export default function EmployeeActions({
  employee,
}: {
  employee: EmployeeListItem;
}) {
  const router = useRouter();
  const onOpen = useUserSheet((state) => state.onOpen )
  const { openConfirm } = useConfirmDialog();
  const deactivateUsers = useDeactivateUsers();

  // Admin accounts are editable by admins only (server enforces this too).
  const { roles } = useSessionUser();
  const actorIsAdmin = roles.includes(ROLES.ADMIN);
  const isProtectedAdmin =
    !actorIsAdmin && employee.user.roles.includes(ROLES.ADMIN);

  // Menu items only for permitted actions (the API checks again).
  const canEdit = usePermission("EMPLOYEE_UPDATE");
  const canChangeSalary = usePermission("SALARY_UPDATE");
  const canDeactivate = usePermission("EMPLOYEE_DEACTIVE");
  const canManage = canEdit || canChangeSalary;

  // Changes are checked against the employee's own branch (read-only if inactive).
  const { guard } = useBranchWriteGuard();
  const branchId = employee.user.branchId;

  function confirmDeactivate() {
    guard(() => openConfirm({
      title: `Deactivate ${employee.name}?`,
      description: "This employee will lose access to the CRM. Their HR, payroll and other records are kept.",
      confirmLabel: "Deactivate",
      cancelLabel: "Cancel",
      variant: "destructive",
      onConfirm: async () => {
        await deactivateUsers.mutateAsync([employee.id]);
      },
    }), branchId);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" className="size-8 p-0" />}
      >
        <span className="sr-only">Open menu</span>

        <MoreVertical className="size-4" />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-56 rounded-xl border border-border/60 bg-popover p-1.5 shadow-lg shadow-black/5"
      >
        {/* Primary */}
        <DropdownMenuGroup>
          <DropdownMenuItem
            onClick={() => router.push(`/users/${employee.id}`)}
            className="gap-2.5 rounded-lg px-2.5 py-2.5 text-sm"
          >
            <UserRound className="size-4 text-muted-foreground" />
            <span>View profile</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>

        {canManage && (
          <>
            <DropdownMenuSeparator className="my-1.5" />

            {/* Employee management */}
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-2.5 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70">
                Manage
              </DropdownMenuLabel>
              {canEdit && (
                <DropdownMenuItem className="gap-2.5 rounded-lg px-2.5 py-2"
                disabled={isProtectedAdmin}
                onClick={() => guard(() => onOpen("edit", employee), branchId)}
                >
                  <Pencil className="size-4 text-muted-foreground" />
                  <span>{isProtectedAdmin ? "Edit (admin only)" : "Edit employee"}</span>
                </DropdownMenuItem>
              )}

              {canChangeSalary && (
                <DropdownMenuItem className="gap-2.5 rounded-lg px-2.5 py-2"
                onClick={() => guard(() => onOpen("salary", employee), branchId)}
                  >
                  <WalletCards className="size-4 text-muted-foreground" />
                  <span>Change salary</span>
                </DropdownMenuItem>
              )}

              {canEdit && (
                <DropdownMenuItem className="gap-2.5 rounded-lg px-2.5 py-2" onClick={() => guard(() => onOpen("schedule", employee), branchId)}>
                  <CalendarClock className="size-4 text-muted-foreground" />
                  <span>Change schedule</span>
                </DropdownMenuItem>
              )}
            </DropdownMenuGroup>
          </>
        )}

        <DropdownMenuSeparator className="my-1.5" />

        {/* Utility */}
        <DropdownMenuItem
          className="gap-2.5 rounded-lg px-2.5 py-2"
          onClick={() => navigator.clipboard.writeText(employee.id)}
        >
          <Copy className="size-4 text-muted-foreground" />
          <span>Copy employee ID</span>
        </DropdownMenuItem>

        {canDeactivate && (
          <>
            <DropdownMenuSeparator className="my-1.5" />

            {/* Destructive */}
            <DropdownMenuItem
              disabled={isProtectedAdmin}
              onClick={confirmDeactivate}
              className="
                    gap-2.5 rounded-lg px-2.5 py-2
                    text-destructive
                    focus:bg-destructive/10
                    focus:text-destructive
                  "
            >
              <UserX className="size-4" />
              <span>Deactivate employee</span>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
