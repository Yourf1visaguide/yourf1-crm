import { addDays, istDay, istTime, weekday } from "./calendar";

const HOUR_MS = 60 * 60 * 1000;

/**
 * `hours` clock hours after `since`, with the office's weekly off days (e.g. Sunday) not counted.
 * User's rule (15 Dec): "48 hours means 2 days", not working-shift hours. Used by the counselling
 * check-in (48 h) and the inbox reply time (24 h).
 *   Friday 10:00 + 48 h → Sunday 10:00, but Sunday is off → Monday 10:00.
 * Something that starts on an off day starts counting at midnight of the next working day.
 */
export function addClockHoursSkippingOff(since: Date, hours: number, weeklyOff: readonly number[]): Date {
  const off = new Set(weeklyOff);
  // Safety: a week with no working day (the setting allows at most 6 off days) would never end.
  if (off.size >= 7) return new Date(since.getTime() + hours * HOUR_MS);

  let cursor = since.getTime();
  let remaining = hours * HOUR_MS;
  let day = istDay(since);
  while (off.has(weekday(day))) {
    day = addDays(day, 1);
    cursor = istTime(day, "00:00").getTime();
  }
  for (;;) {
    const dayEnd = istTime(addDays(day, 1), "00:00").getTime();
    if (cursor + remaining <= dayEnd) return new Date(cursor + remaining);
    remaining -= dayEnd - cursor;
    day = addDays(day, 1);
    while (off.has(weekday(day))) day = addDays(day, 1);
    cursor = istTime(day, "00:00").getTime();
  }
}
