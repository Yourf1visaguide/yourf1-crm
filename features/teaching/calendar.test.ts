import { describe, expect, it } from "vitest";
import { absenceAlerts, sprintDays, sprintEnd, type DayAttendance } from "./calendar";
import { ieltsOverall, validScore } from "./schemas";

describe("the language sprint", () => {
  const start = "2026-12-05"; // Saturday
  const sundayOff = [0];

  it("counts calendar days and keeps the weekly off inside the ten-day window", () => {
    expect(sprintEnd(start)).toBe("2026-12-14");
    expect(sprintDays(start, sundayOff)).toHaveLength(10);
    expect(sprintDays(start, sundayOff)[1]).toEqual({ date: "2026-12-06", day: 2, off: true });
  });

  it("skips Sunday and raises one action on Monday for a continuous absence streak", () => {
    const marks = new Map<string, DayAttendance>([["2026-12-05", "ABSENT"], ["2026-12-07", "ABSENT"], ["2026-12-08", "ABSENT"]]);
    expect(absenceAlerts(start, sundayOff, marks)).toEqual(["2026-12-07"]);
    marks.set("2026-12-05", "PRESENT");
    expect(absenceAlerts(start, sundayOff, marks)).toEqual(["2026-12-08"]);
  });

  it("never treats an unmarked working day as absent and starts a new streak after attendance", () => {
    const marks = new Map<string, DayAttendance>([["2026-12-05", "ABSENT"], ["2026-12-08", "ABSENT"], ["2026-12-09", "ABSENT"],
      ["2026-12-10", "PRESENT"], ["2026-12-11", "ABSENT"], ["2026-12-12", "ABSENT"]]);
    expect(absenceAlerts(start, sundayOff, marks)).toEqual(["2026-12-09", "2026-12-12"]);
  });

  it("skips a day marked as no class (off day) like the weekly off, without breaking the streak", () => {
    const marks = new Map<string, DayAttendance>([["2026-12-07", "ABSENT"], ["2026-12-08", "OFF"], ["2026-12-09", "ABSENT"]]);
    expect(absenceAlerts(start, sundayOff, marks)).toEqual(["2026-12-09"]);
  });
});


describe("mock test scores", () => {
  it("rounds the IELTS overall band like IELTS does (.25 up to .5, .75 up to the next band)", () => {
    expect(ieltsOverall([6, 6, 6, 7])).toBe(6.5); // 6.25
    expect(ieltsOverall([6.5, 6.5, 7, 7])).toBe(7); // 6.75
    expect(ieltsOverall([6, 6, 6, 6.5])).toBe(6); // 6.125
    expect(ieltsOverall([7, 7, 7, 7])).toBe(7);
  });

  it("accepts IELTS half bands 0–9 and PTE whole scores 10–90 only", () => {
    expect(validScore("IELTS", 6.5)).toBe(true);
    expect(validScore("IELTS", 6.3)).toBe(false);
    expect(validScore("IELTS", 9.5)).toBe(false);
    expect(validScore("PTE", 65)).toBe(true);
    expect(validScore("PTE", 65.5)).toBe(false);
    expect(validScore("PTE", 5)).toBe(false);
  });
});
