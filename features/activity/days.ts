import { OFFICE_TIME_ZONE } from "@/lib/date-range";
import { addDays, istDay, istTime } from "@/lib/work-time/calendar";

/**
 * Activity is shown day by day. Days and times are the office's (India), the same days the date
 * filter uses, whatever time zone the browser is in.
 */

const dayTitle = new Intl.DateTimeFormat("en-GB", { timeZone: OFFICE_TIME_ZONE, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const clock = new Intl.DateTimeFormat("en-US", { timeZone: OFFICE_TIME_ZONE, hour: "2-digit", minute: "2-digit" });

/** Splits a newest-first list into days, keeping the order. */
export function groupByDay<T extends { createdAt: string }>(items: T[]): { day: string; items: T[] }[] {
  const days: { day: string; items: T[] }[] = [];
  for (const item of items) {
    const day = istDay(new Date(item.createdAt));
    const last = days.at(-1);
    if (last?.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }
  return days;
}

/** "Today · Monday 21 December 2026", "Friday 18 December 2026". */
export function dayHeading(day: string, now = new Date()): string {
  const title = dayTitle.format(istTime(day, "12:00")).replace(",", "");
  const today = istDay(now);
  if (day === today) return `Today · ${title}`;
  if (day === addDays(today, -1)) return `Yesterday · ${title}`;
  return title;
}

export function officeTime(iso: string): string {
  return clock.format(new Date(iso));
}
