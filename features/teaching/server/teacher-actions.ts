import "server-only";

import { prisma } from "@/lib/prisma";
import { settingsResolver } from "@/lib/settings/settings";
import { addDays, istDay, weekday } from "@/lib/work-time/calendar";
import type { ROLES } from "@/prisma/generated/prisma/enums";
import { FINISHED_APPLICATION_STATUSES } from "@/features/client-profile/rules";
import type { TeachingAction } from "@/features/action-center/types";

import { dateOnly, dateKey, teachingScope } from "./roster";

/**
 * Teacher's required actions (owner's rule, 15 Dec), worked out live: nothing to create or close.
 * Each one disappears as soon as the work is done.
 *  - "Attendance not marked today": students whose sprint runs today and who have no mark yet
 *    (attendance locks when the day ends). One item per teacher.
 *  - "Exam not booked": from Day 9 until the exam date is logged (shown up to 30 days after the sprint).
 * Teacher: own students. Admin: every teacher in the selected branches.
 */
export const EXAM_REMINDER_DAYS_AFTER_SPRINT = 30;

type Actor = { id: string; roles: ROLES[] };

const nameOf = (client: { givenName: string | null; surname: string | null }) =>
  [client.givenName, client.surname].filter(Boolean).join(" ") || "Unnamed student";

export async function loadTeacherActions(actor: Actor, branchIds: string[] | null): Promise<TeachingAction[]> {
  const today = istDay(new Date());
  const [settingsFor, rows] = await Promise.all([
    settingsResolver(["office.weeklyOff"]),
    prisma.teachingEnrollment.findMany({
      where: {
        ...teachingScope(actor, branchIds),
        status: { not: "CANCELLED" },
        branch: { isActive: true },
        application: { status: { notIn: [...FINISHED_APPLICATION_STATUSES] } },
        startDate: { lte: dateOnly(today) },
        OR: [
          { endDate: { gte: dateOnly(today) } },
          { finalExamDate: null, endDate: { gte: dateOnly(addDays(today, -EXAM_REMINDER_DAYS_AFTER_SPRINT)) } },
        ],
      },
      orderBy: [{ endDate: "asc" }, { id: "asc" }],
      take: 500,
      select: {
        id: true, teacherId: true, branchId: true, endDate: true, finalExamDate: true,
        teacher: { select: { name: true } },
        application: { select: { client: { select: { givenName: true, surname: true } } } },
        dailyRecords: { where: { recordDate: dateOnly(today) }, select: { id: true } },
      },
    }),
  ]);

  const unmarked = new Map<string, { teacher: string; students: string[] }>();
  const examDue: TeachingAction[] = [];
  for (const row of rows) {
    const end = dateKey(row.endDate);
    const student = nameOf(row.application.client);
    const workingToday = end >= today && !settingsFor(row.branchId)["office.weeklyOff"].includes(weekday(today));
    if (workingToday && row.dailyRecords.length === 0) {
      const entry = unmarked.get(row.teacherId) ?? { teacher: row.teacher.name, students: [] };
      entry.students.push(student);
      unmarked.set(row.teacherId, entry);
    }
    // Day 9 onwards (the sprint ends tomorrow or earlier) without an exam date.
    if (!row.finalExamDate && end <= addDays(today, 1)) {
      examDue.push({
        id: "exam:" + row.id,
        kind: "exam_due",
        title: end < today ? "Sprint finished, exam not booked" : end === today ? "Sprint ends today, exam not booked" : "Sprint ends tomorrow, exam not booked",
        note: null, parentContact: false, student,
        link: "/teaching?student=" + row.id,
        assignee: row.teacherId === actor.id ? null : row.teacher.name,
        canComplete: false, contacts: [],
      });
    }
  }

  const attendanceDue = [...unmarked].map(([teacherId, entry]): TeachingAction => ({
    id: "attendance:" + teacherId,
    kind: "attendance_due",
    title: `Attendance not marked today: ${entry.students.length} student${entry.students.length === 1 ? "" : "s"}`,
    note: "Attendance locks when the day ends.",
    parentContact: false,
    student: entry.students.slice(0, 5).join(", ") + (entry.students.length > 5 ? ` and ${entry.students.length - 5} more` : ""),
    link: "/teaching?view=today",
    assignee: teacherId === actor.id ? null : entry.teacher,
    canComplete: false, contacts: [],
  }));
  return [...attendanceDue, ...examDue];
}
