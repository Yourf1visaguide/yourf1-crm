import { addDays, weekday } from "@/lib/work-time/calendar";

export const SPRINT_DAYS = 10;

export function sprintEnd(start: string) {
  return addDays(start, SPRINT_DAYS - 1);
}

export function sprintDays(start: string, weeklyOff: readonly number[]) {
  return Array.from({ length: SPRINT_DAYS }, (_, index) => {
    const date = addDays(start, index);
    return { date, day: index + 1, off: weeklyOff.includes(weekday(date)) };
  });
}

export type DayAttendance = "PRESENT" | "ABSENT" | "OFF";

/**
 * First actionable date in each streak. Non-teaching days are skipped: the weekly off day and a day
 * marked "no class" (OFF). A present or unmarked working day breaks the streak.
 */
export function absenceAlerts(start: string, weeklyOff: readonly number[], attendance: ReadonlyMap<string, DayAttendance>) {
  let misses = 0;
  return sprintDays(start, weeklyOff).flatMap(({ date, off }) => {
    const mark = attendance.get(date);
    if (off || mark === "OFF") return [];
    misses = mark === "ABSENT" ? misses + 1 : 0;
    return misses === 2 ? [date] : [];
  });
}
