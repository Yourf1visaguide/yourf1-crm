import { describe, expect, it } from "vitest";

import { addWorkingMinutes, dayInfo, istTime, nextWorkingMoment, previousShiftStart, type CalendarDefaults, type PersonTime } from "./calendar";

const defaults: CalendarDefaults = { defaultShift: { start: "09:30", end: "18:30" }, weeklyOff: [0] };
const noData: PersonTime = { schedules: [], attendance: [] };
// Her own shift: 10:00 to 18:30 (from 1 Jan 2026).
const neha: PersonTime = { schedules: [{ startTime: "10:00", endTime: "18:30", effectiveFrom: "2026-01-01", effectiveTo: null }], attendance: [] };

// 2 Dec 2026 is a Wednesday; 6 Dec 2026 is a Sunday.
const at = (day: string, time: string) => istTime(day, time);

describe("working time", () => {
  it("counts the hour inside the shift", () => {
    expect(addWorkingMinutes(neha, at("2026-12-02", "15:00"), 60, defaults)).toEqual(at("2026-12-02", "16:00"));
  });

  it("carries the rest of the hour to the next morning", () => {
    // 30 min left today (18:00 → 18:30), 30 min from 10:00 tomorrow.
    expect(addWorkingMinutes(neha, at("2026-12-02", "18:00"), 60, defaults)).toEqual(at("2026-12-03", "10:30"));
  });

  it("starts counting when her shift starts if the call was due at night", () => {
    expect(addWorkingMinutes(neha, at("2026-12-02", "20:00"), 60, defaults)).toEqual(at("2026-12-03", "11:00"));
  });

  it("skips Sunday", () => {
    // Saturday 5 Dec 18:15 → 15 min Saturday, 45 min Monday 7 Dec from 10:00.
    expect(addWorkingMinutes(neha, at("2026-12-05", "18:15"), 60, defaults)).toEqual(at("2026-12-07", "10:45"));
  });

  it("uses the default shift for someone without a schedule", () => {
    expect(nextWorkingMoment(noData, at("2026-12-02", "07:00"), defaults)).toEqual(at("2026-12-02", "09:30"));
  });

  it("follows biometric attendance: absent days do not count", () => {
    const absentThursday: PersonTime = { ...neha, attendance: [{ day: "2026-12-03", status: "ABSENT", firstCheckInAt: null, lastCheckOutAt: null }] };
    expect(dayInfo(absentThursday, "2026-12-03", defaults)).toEqual({ window: null, absent: true });
    // Due Wed 18:00 → 30 min Wed, Thursday absent, 30 min Friday from 10:00.
    expect(addWorkingMinutes(absentThursday, at("2026-12-02", "18:00"), 60, defaults)).toEqual(at("2026-12-04", "10:30"));
  });

  it("follows the real check-in time when she punched in late", () => {
    const late: PersonTime = { ...neha, attendance: [{ day: "2026-12-02", status: "PRESENT", firstCheckInAt: at("2026-12-02", "11:15"), lastCheckOutAt: null }] };
    expect(nextWorkingMoment(late, at("2026-12-02", "10:00"), defaults)).toEqual(at("2026-12-02", "11:15"));
  });

  it("finds the last working day before a Monday visit (Saturday)", () => {
    expect(previousShiftStart(neha, "2026-12-07", defaults)).toEqual(at("2026-12-05", "10:00"));
  });
});
