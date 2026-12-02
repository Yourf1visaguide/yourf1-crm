"use client";

import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

// Icon tile colours; one per meaning so pages stay consistent.
const TONES = {
  primary: "bg-primary/10 text-primary",
  neutral: "bg-muted text-foreground",
  info: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  success: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  warning: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  danger: "bg-red-500/10 text-red-600 dark:text-red-400",
} as const;

export type StatCardTone = keyof typeof TONES;

type StatCardProps = {
  icon: LucideIcon;
  label: string;
  value: number | string | undefined;
  tone?: StatCardTone;
  /** Small line under the label (e.g. a trend). */
  hint?: React.ReactNode;
  /** When set, the card is a toggle button (e.g. filter the list by this number). */
  onClick?: () => void;
  active?: boolean;
};

/** A number with an icon: used for page summaries (Notifications, Activity...). */
export function StatCard({ icon: Icon, label, value, tone = "neutral", hint, onClick, active }: StatCardProps) {
  const body = (
    <>
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-full", TONES[tone])}>
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 text-left">
        <p className="text-2xl font-semibold leading-tight tabular-nums">{value ?? "—"}</p>
        <p className="truncate text-sm text-muted-foreground">{label}</p>
        {hint && <div className="mt-0.5 text-xs">{hint}</div>}
      </div>
    </>
  );
  const className = "flex items-center gap-3 rounded-xl border bg-card p-4 shadow-xs";

  if (!onClick) return <div className={className}>{body}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(className, "w-full transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring", active && "border-primary ring-1 ring-primary")}
    >
      {body}
    </button>
  );
}
