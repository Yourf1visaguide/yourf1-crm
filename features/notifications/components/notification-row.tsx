"use client";

import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Mail, MailOpen, MoreHorizontal, Trash2 } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

import { useNotificationAction } from "../api/use-notifications";
import { contextLine, dueLabel, notificationTime } from "../format";
import type { NotificationItem } from "../types";
import { CATEGORY_STYLE, PILL, PRIORITY_STYLE } from "./notification-visuals";

type Props = {
  item: NotificationItem;
  // "compact" = header bell; "full" = notifications page (pills, checkbox, priority edge).
  variant?: "compact" | "full";
  // Called after the click navigates (e.g. to close the bell dropdown).
  onNavigate?: () => void;
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
};

export function NotificationRow({ item, variant = "full", onNavigate, selected, onSelectedChange }: Props) {
  const router = useRouter();
  const action = useNotificationAction();
  const unread = !item.readAt;
  const archived = Boolean(item.archivedAt);
  const category = CATEGORY_STYLE[item.category];
  const priority = unread ? PRIORITY_STYLE[item.priority] : undefined;
  const Icon = priority?.icon ?? category.icon;
  const due = dueLabel(item.dueAt);
  const context = contextLine(item);

  function open() {
    if (unread) action.mutate({ action: "read", ids: [item.id] });
    if (item.link) {
      router.push(item.link);
      onNavigate?.();
    }
  }

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<button type="button" className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" />}
        aria-label="More actions"
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {unread ? (
          <DropdownMenuItem onClick={() => action.mutate({ action: "read", ids: [item.id] })}>
            <MailOpen className="size-4" /> Mark as read
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={() => action.mutate({ action: "unread", ids: [item.id] })}>
            <Mail className="size-4" /> Mark as unread
          </DropdownMenuItem>
        )}
        {archived ? (
          <DropdownMenuItem onClick={() => action.mutate({ action: "unarchive", ids: [item.id] })}>
            <ArchiveRestore className="size-4" /> Move to inbox
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={() => action.mutate({ action: "clear", ids: [item.id] })}>
            <Archive className="size-4" /> Archive
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => action.mutate({ action: "delete", ids: [item.id] })}>
          <Trash2 className="size-4" /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const rowProps = {
    role: "button" as const,
    tabIndex: 0,
    onClick: open,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open();
      }
    },
  };

  // ---------------------------------------------------------------- bell (compact)
  if (variant === "compact") {
    return (
      <div
        {...rowProps}
        className={cn(
          "group flex items-start gap-3 px-4 py-3 outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/60",
          unread && "bg-primary/3",
        )}
      >
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", priority?.tile ?? category.tile)}>
          <Icon className="size-4" />
        </span>

        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-sm", unread ? "font-semibold" : "font-medium text-foreground/80")}>{item.title}</p>
          <p className="truncate text-xs text-muted-foreground">{context ?? item.message}</p>
          {due && <p className={cn("mt-0.5 text-xs font-medium", due.overdue ? "text-red-600 dark:text-red-400" : "text-orange-600 dark:text-orange-400")}>{due.text}</p>}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className="text-xs text-muted-foreground">{notificationTime(item.createdAt)}</span>
          <div className="flex items-center gap-1" onClick={(event) => event.stopPropagation()}>
            <span className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">{menu}</span>
            {unread && <span className="size-2 rounded-full bg-primary" aria-label="Unread" />}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------- page (full)
  return (
    <div
      {...rowProps}
      className={cn(
        "group flex items-start gap-3 px-4 py-3.5 outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/50",
        priority?.row,
      )}
    >
      {onSelectedChange && (
        // Selecting must not open the notification.
        <span onClick={(event) => event.stopPropagation()} className="pt-2">
          <Checkbox checked={Boolean(selected)} onCheckedChange={(value) => onSelectedChange(value === true)} aria-label={`Select "${item.title}"`} />
        </span>
      )}

      <span className="flex w-2 justify-center pt-3.5">{unread && <span className="size-2 rounded-full bg-primary" aria-label="Unread" />}</span>

      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", priority?.tile ?? category.tile)}>
        <Icon className="size-4.5" />
      </span>

      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", unread ? "font-semibold" : "font-medium text-foreground/80")}>{item.title}</p>
        {context && <p className="truncate text-xs text-muted-foreground">{context}</p>}
        <p className="line-clamp-2 text-sm text-muted-foreground">{item.message}</p>
        {/* Small screens: pills under the text. */}
        <div className="mt-1.5 flex flex-wrap gap-1.5 sm:hidden">
          {due && <span className={cn(PILL, due.overdue ? PRIORITY_STYLE.URGENT?.pill : PRIORITY_STYLE.HIGH?.pill)}>{due.text}</span>}
          <span className={cn(PILL, category.pill)}>{category.label}</span>
        </div>
      </div>

      <div className="hidden shrink-0 items-center gap-2 pt-1 sm:flex">
        {due && <span className={cn(PILL, due.overdue ? PRIORITY_STYLE.URGENT?.pill : PRIORITY_STYLE.HIGH?.pill)}>{due.text}</span>}
        {!due && item.priority === "URGENT" && unread && <span className={cn(PILL, PRIORITY_STYLE.URGENT?.pill)}>Needs attention</span>}
        <span className={cn(PILL, category.pill)}>{category.label}</span>
      </div>

      <div className="flex shrink-0 items-center gap-1 pt-1" onClick={(event) => event.stopPropagation()}>
        <span className="hidden w-24 text-right text-xs text-muted-foreground md:inline">{notificationTime(item.createdAt)}</span>
        {menu}
      </div>
    </div>
  );
}
