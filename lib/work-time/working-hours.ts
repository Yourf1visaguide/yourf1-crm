import "server-only";

import { prisma } from "@/lib/prisma";
import { settingsResolver } from "@/lib/settings/settings";

import { addDays, istDay, type CalendarDefaults, type PersonTime } from "./calendar";

const dateOnly = (value: Date) => value.toISOString().slice(0, 10);

/**
 * Loads what the working-time rules need for these people: their schedules, attendance from
 * `fromDay` for three weeks (empty until biometric attendance is connected), and the default shift
 * and weekly off of THEIR branch (branch value → company value → default).
 * One call per job run, then the pure functions in ./calendar do the maths.
 */
export async function loadWorkTime(userIds: string[], fromDay = istDay(new Date())) {
  const ids = [...new Set(userIds)];
  const [settingsFor, users] = await Promise.all([
    settingsResolver(["office.defaultShift", "office.weeklyOff"]),
    ids.length
      ? prisma.user.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            branchId: true,
            employee: {
              select: {
                schedules: { select: { startTime: true, endTime: true, effectiveFrom: true, effectiveTo: true } },
                attendanceRecords: {
                  where: { attendanceDate: { gte: new Date(`${addDays(fromDay, -1)}T00:00:00.000Z`), lte: new Date(`${addDays(fromDay, 21)}T00:00:00.000Z`) } },
                  select: { attendanceDate: true, status: true, firstCheckInAt: true, lastCheckOutAt: true },
                },
              },
            },
          },
        })
      : [],
  ]);

  const toDefaults = (branchId: string | null | undefined): CalendarDefaults => {
    const values = settingsFor(branchId);
    return { defaultShift: values["office.defaultShift"], weeklyOff: values["office.weeklyOff"] };
  };

  const people = new Map<string, PersonTime>();
  const branches = new Map<string, string | null>();
  for (const user of users) {
    branches.set(user.id, user.branchId);
    const employee = user.employee;
    people.set(user.id, {
      schedules: (employee?.schedules ?? []).map((row) => ({
        startTime: row.startTime,
        endTime: row.endTime,
        effectiveFrom: dateOnly(row.effectiveFrom),
        effectiveTo: row.effectiveTo ? dateOnly(row.effectiveTo) : null,
      })),
      attendance: (employee?.attendanceRecords ?? []).map((row) => ({
        day: dateOnly(row.attendanceDate),
        status: row.status,
        firstCheckInAt: row.firstCheckInAt,
        lastCheckOutAt: row.lastCheckOutAt,
      })),
    });
  }

  // Someone without an employee record (e.g. an admin) follows the default shift.
  const empty: PersonTime = { schedules: [], attendance: [] };
  return {
    person: (userId: string) => people.get(userId) ?? empty,
    // Office hours of this person's own branch.
    defaultsFor: (userId: string) => toDefaults(branches.get(userId)),
    // Office hours of a branch (e.g. when Reception opens there).
    branchDefaults: toDefaults,
  };
}
