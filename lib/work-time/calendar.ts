/**
 * Working time of one person, in India time (IST, no daylight saving). Pure functions: the data
 * (schedules, attendance, defaults) is loaded elsewhere, so this is unit-tested.
 *
 * Order for a day:
 *  1. Weekly off (Sunday by default)        → not working
 *  2. Attendance for that day (biometric)   → absent: not working; punched in: from the punch
 *  3. Their work schedule (in / out time)
 *  4. The default shift from Settings
 * Until the biometric machine fills attendance, step 2 finds nothing and is skipped.
 */

const IST_OFFSET = "+05:30";
const DAY_MS = 86_400_000;
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD

export type Shift = { start: string; end: string }; // "HH:MM"
export type ScheduleRow = { startTime: string; endTime: string; effectiveFrom: string; effectiveTo: string | null }; // dates YYYY-MM-DD
export type AttendanceRow = { day: string; status: "PRESENT" | "ABSENT"; firstCheckInAt: Date | null; lastCheckOutAt: Date | null };
export type PersonTime = { schedules: ScheduleRow[]; attendance: AttendanceRow[] };
export type CalendarDefaults = { defaultShift: Shift; weeklyOff: number[] };
export type Window = { start: Date; end: Date };

export function istDay(date: Date): string {
  return dayFormat.format(date);
}

export function istTime(day: string, time: string): Date {
  return new Date(`${day}T${time}:00.000${IST_OFFSET}`);
}

export function addDays(day: string, days: number): string {
  return istDay(new Date(istTime(day, "12:00").getTime() + days * DAY_MS));
}

export function weekday(day: string): number {
  return istTime(day, "12:00").getUTCDay(); // 12:00 IST is the same calendar day in UTC
}

const VALID_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function scheduleFor(person: PersonTime, day: string): Shift | null {
  const row = person.schedules
    .filter((item) => item.effectiveFrom <= day && (!item.effectiveTo || item.effectiveTo >= day))
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
  if (!row || !VALID_TIME.test(row.startTime) || !VALID_TIME.test(row.endTime) || row.startTime >= row.endTime) return null;
  return { start: row.startTime, end: row.endTime };
}

export type DayInfo = { window: Window | null; absent: boolean };

/** One person's working window on one day (null = not working). */
export function dayInfo(person: PersonTime, day: string, defaults: CalendarDefaults): DayInfo {
  if (defaults.weeklyOff.includes(weekday(day))) return { window: null, absent: false };

  const shift = scheduleFor(person, day) ?? defaults.defaultShift;
  const planned = { start: istTime(day, shift.start), end: istTime(day, shift.end) };

  const attendance = person.attendance.find((row) => row.day === day);
  if (attendance?.status === "ABSENT") return { window: null, absent: true };
  if (attendance?.status === "PRESENT") {
    // Real punches: from the first check-in. The last check-out may be a mid-day exit, so the day
    // never ends before the planned end.
    const start = attendance.firstCheckInAt ?? planned.start;
    const lastOut = attendance.lastCheckOutAt;
    const end = lastOut && lastOut > planned.end ? lastOut : planned.end;
    return { window: end > start ? { start, end } : null, absent: false };
  }
  return { window: planned, absent: false };
}

const MAX_DAYS = 21; // never search further (e.g. long leave)

/**
 * The moment `minutes` of this person's working time have passed after `from`.
 * Time outside their shift (nights, Sundays, absence) does not count. null = not within 3 weeks.
 */
export function addWorkingMinutes(person: PersonTime, from: Date, minutes: number, defaults: CalendarDefaults): Date | null {
  let remaining = minutes * 60_000;
  let day = istDay(from);
  for (let index = 0; index < MAX_DAYS; index++, day = addDays(day, 1)) {
    const { window } = dayInfo(person, day, defaults);
    if (!window) continue;
    const start = Math.max(window.start.getTime(), from.getTime());
    const available = window.end.getTime() - start;
    if (available <= 0) continue;
    if (available >= remaining) return new Date(start + remaining);
    remaining -= available;
  }
  return null;
}

/** `from` if they are working then, otherwise the start of their next working window. */
export function nextWorkingMoment(person: PersonTime, from: Date, defaults: CalendarDefaults): Date | null {
  let day = istDay(from);
  for (let index = 0; index < MAX_DAYS; index++, day = addDays(day, 1)) {
    const { window } = dayInfo(person, day, defaults);
    if (!window || window.end <= from) continue;
    return window.start > from ? window.start : from;
  }
  return null;
}

/** Start of their working window on `day`, or null if they are off that day. */
export function shiftStart(person: PersonTime, day: string, defaults: CalendarDefaults): Date | null {
  return dayInfo(person, day, defaults).window?.start ?? null;
}

/** Start of their last working day before `day` (searching back up to 3 weeks). */
export function previousShiftStart(person: PersonTime, day: string, defaults: CalendarDefaults): Date | null {
  let current = addDays(day, -1);
  for (let index = 0; index < MAX_DAYS; index++, current = addDays(current, -1)) {
    const start = shiftStart(person, current, defaults);
    if (start) return start;
  }
  return null;
}
