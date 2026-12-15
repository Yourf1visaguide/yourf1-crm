import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  teachingEnrollment: {
    findMany: vi.fn().mockResolvedValue([]),
    groupBy: vi.fn().mockResolvedValue([]),
    count: vi.fn().mockResolvedValue(0),
  },
  task: { findMany: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/settings/settings", () => ({ settingsResolver: async () => () => ({ "office.weeklyOff": [] }) }));

import { loadRoster } from "./roster";

const teacher = { id: "teacher", name: "Teacher", username: null, email: "teacher@example.test",
  employeeId: "employee", branchId: "branch", branchAccesses: [], roles: ["TEACHER" as const] };
const dates = { from: "2026-12-01", to: "2026-12-09" };

// The first findMany call is the page of students (the second one counts "need attention").
const pageQuery = () => db.teachingEnrollment.findMany.mock.calls[0][0];

beforeEach(() => db.teachingEnrollment.findMany.mockClear());

it("searches each word across student names and application codes within the roster scope", async () => {
  await loadRoster(teacher, ["branch"], dates, 2, undefined, "Asha APP_1");
  const { where, skip, take, select } = pageQuery();
  expect(where).toMatchObject({
    teacherId: "teacher", branchId: { in: ["branch"] },
    startDate: { lte: new Date("2026-12-09") }, endDate: { gte: new Date("2026-12-01") },
    AND: [
      { OR: expect.arrayContaining([{ application: { client: { givenName: { contains: "Asha", mode: "insensitive" } } } }]) },
      { OR: expect.arrayContaining([{ application: { applicationCode: { contains: "APP\\_1", mode: "insensitive" } } }]) },
    ],
  });
  // The list never loads the private progress logs, and only the attendance needed for the %.
  expect(select.progressLogs).toBe(false);
  expect(select.dailyRecords).toEqual({ select: { attendance: true } });
  expect(skip).toBe(25);
  expect(take).toBe(25);
  expect(db.teachingEnrollment.groupBy.mock.lastCall![0].where).toEqual(where);
});

it("opens a linked student within the teacher scope independently of search; the private log comes with the teacher's own student", async () => {
  await loadRoster(teacher, ["branch"], dates, 1, "enrollment", "unrelated");
  // Every day's log of the student (also one Admin wrote); the scope below keeps other teachers out.
  expect(pageQuery().select.progressLogs.where).toBeUndefined();
  expect(pageQuery().where).toEqual({ id: "enrollment", teacherId: "teacher", branchId: { in: ["branch"] } });
});
