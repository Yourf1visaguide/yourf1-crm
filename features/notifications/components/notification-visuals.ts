import {
  AlertTriangle,
  ClipboardCheck,
  FileText,
  Settings2,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { NotificationCategoryKey, NotificationPriorityKey } from "@/lib/notifications/catalogue";

/**
 * One place for notification colours, so the bell and the full page look the same.
 * Soft tints (10–15% opacity) keep it calm in light and dark themes; colour carries meaning
 * (category, priority) rather than decoration.
 */
export const CATEGORY_STYLE: Record<NotificationCategoryKey, { icon: LucideIcon; tile: string; pill: string; label: string }> = {
  LEADS: {
    icon: UserPlus,
    tile: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    pill: "border-blue-500/20 bg-blue-500/5 text-blue-700 dark:text-blue-300",
    label: "Lead",
  },
  APPLICATIONS: {
    icon: FileText,
    tile: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    pill: "border-amber-500/20 bg-amber-500/5 text-amber-700 dark:text-amber-300",
    label: "Application",
  },
  FINANCE: {
    icon: Wallet,
    tile: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    pill: "border-emerald-500/20 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300",
    label: "Finance",
  },
  TASKS: {
    icon: ClipboardCheck,
    tile: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    pill: "border-violet-500/20 bg-violet-500/5 text-violet-700 dark:text-violet-300",
    label: "Task",
  },
  SYSTEM: {
    icon: Settings2,
    tile: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
    pill: "border-slate-500/20 bg-slate-500/5 text-slate-700 dark:text-slate-300",
    label: "Integration",
  },
};

/** Priority overrides the tile (warning icon) and tints the row with a coloured left edge. */
export const PRIORITY_STYLE: Partial<Record<NotificationPriorityKey, { tile: string; row: string; pill: string; icon: LucideIcon }>> = {
  URGENT: {
    icon: AlertTriangle,
    tile: "bg-red-500/10 text-red-600 dark:text-red-400",
    row: "border-l-[3px] border-l-red-500 bg-red-500/4",
    pill: "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300",
  },
  HIGH: {
    icon: AlertTriangle,
    tile: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
    row: "border-l-[3px] border-l-orange-500 bg-orange-500/4",
    pill: "border-orange-500/20 bg-orange-500/10 text-orange-700 dark:text-orange-300",
  },
};

export const PILL = "inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-xs font-medium";
