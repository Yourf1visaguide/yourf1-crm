import { z } from "zod";

export const ROSTER_SEARCH_LIMIT = 120;

// Date limits (agreed 15 Dec): a sprint starts at most 7 days back (late entry) and at most 60 days
// ahead; an exam is booked from today up to one year ahead.
export const START_DATE_PAST_DAYS = 7;
export const START_DATE_FUTURE_DAYS = 60;
export const EXAM_DATE_FUTURE_DAYS = 365;

const course = z.enum(["IELTS", "PTE"]);
const shortText = (max: number) => z.string().trim().max(max);

export const enrollmentInput = z.object({
  teacherId: z.string().trim().min(1).max(50),
  startDate: z.iso.date(),
  courseType: course,
});

// Change teacher / start date / course (Reception + Admin). Dates and course only before any attendance.
export const enrollmentUpdateInput = enrollmentInput;

// "Stop sprint" (teacher or Admin) and "Resume" (Admin).
export const STOP_REASONS = {
  STOPPED_COMING: "Student stopped coming",
  LEFT: "Student left / dropped the plan",
  FILE_CLOSED: "File closed or visa refused",
  HAS_SCORE: "Already has the required score",
  OTHER: "Other reason",
} as const;
export const sprintStatusInput = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("stop"),
    reason: z.enum(Object.keys(STOP_REASONS) as [keyof typeof STOP_REASONS, ...(keyof typeof STOP_REASONS)[]]),
    note: shortText(200).optional(),
  }),
  z.object({ action: z.literal("resume") }),
]);

export const dayInput = z.object({
  type: z.literal("attendance"),
  date: z.iso.date(),
  // OFF = no class that day (holiday / class not held): left out of attendance %.
  attendance: z.enum(["PRESENT", "ABSENT", "OFF"]),
  deliveryMode: z.enum(["ONLINE", "OFFLINE"]),
  studyMode: z.enum(["GROUP", "SPECIAL_ATTENTION"]),
  disciplineFlag: z.boolean(),
});

// One-click discipline flag from the teacher's screen (owner: "keep the teacher focused on teaching").
export const disciplineInput = z.object({
  type: z.literal("discipline"),
  date: z.iso.date(),
  flagged: z.boolean(),
  note: shortText(300).optional(),
});

export const progressInput = z.object({
  type: z.literal("progress"),
  date: z.iso.date(),
  strategyNotes: shortText(2000),
  strongAreas: shortText(1000),
  weakAreas: shortText(1000),
  estimatedDaysToTest: z.number().int().min(0).max(365).nullable(),
});

const score = z.number().min(0).max(90);
export const mockTestInput = z.object({
  type: z.literal("mock"),
  date: z.iso.date(),
  courseType: course,
  listening: score,
  reading: score,
  writing: score,
  speaking: score,
  // PTE gives its own overall score; for IELTS the server works it out from the four bands.
  overall: score.nullable(),
  note: shortText(300).optional(),
});

export const recordInput = z.discriminatedUnion("type", [
  dayInput,
  disciplineInput,
  progressInput,
  mockTestInput,
  z.object({ type: z.literal("mock_delete"), id: z.string().trim().min(1).max(64) }),
  z.object({ type: z.literal("target"), targetScore: score.nullable() }),
  z.object({ type: z.literal("exam"), date: z.iso.date(), courseType: course }),
]);

export type RecordInput = z.infer<typeof recordInput>;

export const urgentPrepInput = z.object({
  note: z.string().trim().min(3, "Write what is blocking the file (e.g. needs Writing 6.5 by 20 Jan).").max(300),
});

/** IELTS bands go in steps of 0.5 (0–9); PTE scores are whole numbers (10–90). */
export function validScore(courseType: "IELTS" | "PTE", value: number) {
  return courseType === "IELTS" ? value >= 0 && value <= 9 && Number.isInteger(value * 2) : value >= 10 && value <= 90 && Number.isInteger(value);
}

/**
 * IELTS overall band = average of the four bands, rounded to the nearest half band
 * (x.25 rounds up to x.5, x.75 rounds up to the next whole band).
 */
export function ieltsOverall(bands: [number, number, number, number]) {
  const average = bands.reduce((sum, band) => sum + band, 0) / 4;
  return Math.floor(average * 2 + 0.5) / 2;
}
