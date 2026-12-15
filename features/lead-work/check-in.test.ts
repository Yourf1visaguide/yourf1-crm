import { describe, expect, it } from "vitest";

import { checkInDueAt } from "./check-in";

// India time. 11 Dec 2026 is a Friday, 13 Dec a Sunday (weekly off by default).
const ist = (value: string) => new Date(`${value}:00.000+05:30`);
const SUNDAY_OFF = [0];

describe("counselling check-in clock (48 clock hours, weekly off skipped)", () => {
  it("Monday 10:00 → Wednesday 10:00", () => {
    expect(checkInDueAt(ist("2026-12-14T10:00"), 48, SUNDAY_OFF)).toEqual(ist("2026-12-16T10:00"));
  });

  it("Friday 10:00 → Monday 10:00 (Sunday not counted)", () => {
    expect(checkInDueAt(ist("2026-12-11T10:00"), 48, SUNDAY_OFF)).toEqual(ist("2026-12-14T10:00"));
  });

  it("Saturday 10:00 → Tuesday 10:00", () => {
    expect(checkInDueAt(ist("2026-12-12T10:00"), 48, SUNDAY_OFF)).toEqual(ist("2026-12-15T10:00"));
  });

  it("assigned on the off day: counting starts Monday 00:00", () => {
    expect(checkInDueAt(ist("2026-12-13T15:00"), 48, SUNDAY_OFF)).toEqual(ist("2026-12-16T00:00"));
  });

  it("no weekly off: plain 48 hours", () => {
    expect(checkInDueAt(ist("2026-12-11T10:00"), 48, [])).toEqual(ist("2026-12-13T10:00"));
  });

  it("crosses midnight within a working day pair", () => {
    expect(checkInDueAt(ist("2026-12-14T20:00"), 12, SUNDAY_OFF)).toEqual(ist("2026-12-15T08:00"));
  });

  it("a whole week off falls back to plain hours (never loops)", () => {
    expect(checkInDueAt(ist("2026-12-14T10:00"), 48, [0, 1, 2, 3, 4, 5, 6])).toEqual(ist("2026-12-16T10:00"));
  });
});

describe("inbox reply time (24 clock hours, Sunday skipped)", () => {
  it("Saturday 18:00 message → due Monday 18:00", () => {
    expect(checkInDueAt(ist("2026-12-12T18:00"), 24, SUNDAY_OFF)).toEqual(ist("2026-12-14T18:00"));
  });
  it("Tuesday 09:00 message → due Wednesday 09:00", () => {
    expect(checkInDueAt(ist("2026-12-15T09:00"), 24, SUNDAY_OFF)).toEqual(ist("2026-12-16T09:00"));
  });
});
