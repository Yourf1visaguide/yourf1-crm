import { differenceInMinutes, format, formatDistanceToNowStrict, isToday, isYesterday } from "date-fns";

import type { NotificationItem } from "./types";

/** "2 min ago", "Yesterday, 4:30 PM", "3 Dec, 10:15 AM". */
export function notificationTime(iso: string): string {
  const date = new Date(iso);
  if (isToday(date)) {
    return differenceInMinutes(new Date(), date) < 1 ? "just now" : `${formatDistanceToNowStrict(date)} ago`;
  }
  if (isYesterday(date)) return `Yesterday, ${format(date, "h:mm a")}`;
  return format(date, "d MMM, h:mm a");
}

/** "Due in 2 hours" / "Overdue by 1 day"; overdue is shown in the warning color. */
export function dueLabel(iso: string | null): { text: string; overdue: boolean } | null {
  if (!iso) return null;
  const due = new Date(iso);
  const distance = formatDistanceToNowStrict(due);
  return due.getTime() < Date.now() ? { text: `Overdue by ${distance}`, overdue: true } : { text: `Due in ${distance}`, overdue: false };
}

/** Context line: "Rahul Sharma · LD-2048 · Ludhiana Branch · ₹15,000". */
export function contextLine(item: NotificationItem): string | null {
  const context = item.context;
  if (!context) return null;
  const parts = [context.studentName, context.leadCode, context.amount, context.detail, context.branchName].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Today / Yesterday / Earlier groups, keeping newest-first order. */
export function groupByDay(items: NotificationItem[]): { label: string; items: NotificationItem[] }[] {
  const groups: Record<"Today" | "Yesterday" | "Earlier", NotificationItem[]> = { Today: [], Yesterday: [], Earlier: [] };
  for (const item of items) {
    const date = new Date(item.createdAt);
    groups[isToday(date) ? "Today" : isYesterday(date) ? "Yesterday" : "Earlier"].push(item);
  }
  return (["Today", "Yesterday", "Earlier"] as const).filter((label) => groups[label].length > 0).map((label) => ({ label, items: groups[label] }));
}
