import { describe, expect, it } from "vitest";

import { dateStringToLocalDate as d, formatDateRangeValue, pickDay } from "@/lib/date-range";

import { dayHeading, groupByDay, officeTime } from "./days";
import { ACTIVITY_GROUP_LABEL } from "./describe";
import { activityQuerySchema } from "./schemas";

describe("activity day by day (India time)", () => {
  it("splits at India midnight, not UTC midnight", () => {
    const at = (createdAt: string) => ({ createdAt });
    const days = groupByDay([at("2026-12-18T18:30:00.000Z"), at("2026-12-18T18:29:59.999Z"), at("2026-12-17T18:30:00.000Z"), at("2026-12-17T18:29:59.999Z")]);
    expect(days.map((day) => [day.day, day.items.length])).toEqual([["2026-12-19", 1], ["2026-12-18", 2], ["2026-12-17", 1]]);
    expect(officeTime("2026-12-17T18:30:00.000Z")).toBe("12:00 AM");
  });

  it("names today and yesterday", () => {
    const now = new Date("2026-12-20T19:00:00.000Z"); // 21 Dec, 00:30 in India
    expect(dayHeading("2026-12-21", now)).toBe("Today · Monday 21 December 2026");
    expect(dayHeading("2026-12-20", now)).toBe("Yesterday · Sunday 20 December 2026");
    expect(dayHeading("2026-12-18", now)).toBe("Friday 18 December 2026");
  });

  it("accepts every type the page offers", () => {
    for (const group of Object.keys(ACTIVITY_GROUP_LABEL)) {
      expect(activityQuerySchema.safeParse({ from: "2026-12-18", to: "2026-12-18", group }).success, group).toBe(true);
    }
  });
});

describe("date picker clicks", () => {
  const text = (range: { from: Date; to: Date }) => `${formatDateRangeValue(range.from)}..${formatDateRangeValue(range.to)}`;
  const week = { from: d("2026-12-14"), to: d("2026-12-21") };

  it("one click = that one day; a second click = a range, in either order", () => {
    const one = pickDay(week, d("2026-12-18"), false);
    expect(text(one)).toBe("2026-12-18..2026-12-18");
    expect(text(pickDay(one, d("2026-12-20"), true))).toBe("2026-12-18..2026-12-20");
    expect(text(pickDay(one, d("2026-12-16"), true))).toBe("2026-12-16..2026-12-18");
    expect(text(pickDay(one, d("2026-12-18"), true))).toBe("2026-12-18..2026-12-18");
  });
});
