import { addClockHoursSkippingOff } from "@/lib/work-time/clock-hours";

/** Lead statuses the counselling check-in watches (Cold, Rejected and Converted end it). */
export const CHECK_IN_STATUSES = ["COUNSELORASSIGNED", "COUNSELLING"] as const;

/** When the counsellor's check-in is due: clock hours after `since`, weekly off days skipped. */
export const checkInDueAt = addClockHoursSkippingOff;
