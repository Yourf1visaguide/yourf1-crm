/**
 * Pure rules of the missing-document reminders (unit-tested; used by the job tick).
 */
import { istDay, istTime, weekday } from "@/lib/work-time/calendar";

const DAY_MS = 86_400_000;

/** "Passport, 12th marksheet and 2 more" */
export function documentListText(names: string[], show = 3) {
  if (names.length <= show) return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
  return `${names.slice(0, show).join(", ")} and ${names.length - show} more`;
}

/** Is the branch's office open right now? (weekly off + default shift from Settings, IST) */
export function officeOpen(now: Date, settings: { weeklyOff: number[]; shift: { start: string; end: string } }) {
  const day = istDay(now);
  if (settings.weeklyOff.includes(weekday(day))) return false;
  return now >= istTime(day, settings.shift.start) && now < istTime(day, settings.shift.end);
}

/** When an item is next due: its saved date, else N days after it started being tracked. */
export function reminderDueAt(item: { nextReminderAt: Date | null; trackingStartedAt: Date }, everyDays: number) {
  return item.nextReminderAt ?? new Date(item.trackingStartedAt.getTime() + everyDays * DAY_MS);
}
