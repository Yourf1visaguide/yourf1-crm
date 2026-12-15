import "server-only";

import { isAdmin } from "@/lib/auth/admin-guard";
import type { requirePermission } from "@/lib/auth/require-permission";
import type { DateRangeValue } from "@/lib/date-range";
import { prisma } from "@/lib/prisma";
import { settingsResolver } from "@/lib/settings/settings";
import { addDays, istDay, weekday } from "@/lib/work-time/calendar";
import type { Prisma } from "@/prisma/generated/prisma/client";

import { sprintDays } from "../calendar";

type Actor = Awaited<ReturnType<typeof requirePermission>>;

export const dateOnly = (date: string) => new Date(date + "T00:00:00Z");
export const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const num = (value: Prisma.Decimal | null) => (value === null ? null : Number(value));

// Open Reception / teacher actions that mean "this student needs attention".
const ATTENTION_TASK = {
  type: { in: ["TEACHING_PARENT_CONTACT", "TEACHING_URGENT_PREP"] },
  entityType: { in: ["TeachingAbsence", "TeachingDiscipline", "TeachingUrgentPrep"] },
  status: { in: ["OPEN", "IN_PROGRESS"] },
} satisfies Prisma.TaskWhereInput;

export function teachingScope(actor: Pick<Actor, "id" | "roles">, branchIds: string[] | null): Prisma.TeachingEnrollmentWhereInput {
  return {
    ...(isAdmin(actor.roles) ? {} : { teacherId: actor.id }),
    ...(branchIds === null ? {} : { branchId: { in: branchIds } }),
  };
}

function rosterSearch(search: string): Prisma.TeachingEnrollmentWhereInput[] {
  if (!search) return [];

  return search.split(/\s+/).map((word) => {
    const match = { contains: word.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
    return {
      OR: [
        { application: { applicationCode: match } },
        { application: { client: { givenName: match } } },
        { application: { client: { middleName: match } } },
        { application: { client: { surname: match } } },
      ],
    };
  });
}

/** Open attention tasks per lead: parent contact (absences / discipline) and urgent prep. */
async function attentionByLead(leadIds: string[]) {
  if (leadIds.length === 0) return new Map<string, { parent: number; urgent: number }>();
  const tasks = await prisma.task.findMany({ where: { ...ATTENTION_TASK, leadId: { in: leadIds } }, select: { leadId: true, type: true } });
  const map = new Map<string, { parent: number; urgent: number }>();
  for (const task of tasks) {
    if (!task.leadId) continue;
    const entry = map.get(task.leadId) ?? { parent: 0, urgent: 0 };
    if (task.type === "TEACHING_URGENT_PREP") entry.urgent += 1;
    else entry.parent += 1;
    map.set(task.leadId, entry);
  }
  return map;
}

/** Where a sprint is today: not started yet, Day N of 10, or finished. */
function sprintState(start: string, end: string, today: string) {
  if (today < start) return { phase: "upcoming" as const, day: 0 };
  if (today > end) return { phase: "completed" as const, day: 10 };
  const day = Math.round((dateOnly(today).getTime() - dateOnly(start).getTime()) / 86_400_000) + 1;
  return { phase: "active" as const, day };
}

export async function loadRoster(actor: Actor, branchIds: string[] | null, range: DateRangeValue, page: number, studentId?: string, search = "") {
  const today = istDay(new Date());
  const listWhere: Prisma.TeachingEnrollmentWhereInput = {
    ...teachingScope(actor, branchIds),
    ...(studentId ? { id: studentId } : { startDate: { lte: dateOnly(range.to) }, endDate: { gte: dateOnly(range.from) }, AND: rosterSearch(search) }),
  };
  // The list shows a summary; only the student page needs the daily data.
  const includeDays = Boolean(studentId);
  const pageSize = 25;
  const [rows, courses, inScope, examsSoon, settingsFor] = await Promise.all([
    prisma.teachingEnrollment.findMany({
      where: listWhere, orderBy: [{ startDate: "desc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize,
      select: {
        id: true, teacherId: true, status: true, stoppedAt: true, stopReason: true, courseType: true, startDate: true, endDate: true, finalExamDate: true, finalExamType: true, targetScore: true,
        branchId: true, branch: { select: { name: true, isActive: true } }, teacher: { select: { name: true } },
        application: { select: { applicationCode: true, status: true, originatingLeadId: true, clientId: true,
          client: { select: { givenName: true, middleName: true, surname: true } } } },
        mockTests: {
          orderBy: [{ testDate: "desc" }, { createdAt: "desc" }],
          ...(includeDays ? {} : { take: 1 }),
          select: { id: true, testDate: true, courseType: true, listening: true, reading: true, writing: true, speaking: true, overall: true, note: true },
        },
        dailyRecords: includeDays
          ? { select: { recordDate: true, attendance: true, deliveryMode: true, studyMode: true, disciplineFlaggedAt: true, disciplineNote: true } }
          : { select: { attendance: true } },
        // Private log: the student's own teacher (teachingScope) and Admin see every day's log.
        progressLogs: includeDays && {
          orderBy: { recordDate: "asc" },
          select: { recordDate: true, strategyNotes: true, strongAreas: true, weakAreas: true, estimatedDaysToTest: true },
        },
      },
    }),
    prisma.teachingEnrollment.groupBy({ by: ["courseType"], where: listWhere, _count: { _all: true } }),
    studentId ? [] : prisma.teachingEnrollment.findMany({ where: listWhere, select: { application: { select: { originatingLeadId: true } } } }),
    studentId ? 0 : prisma.teachingEnrollment.count({ where: { ...listWhere, finalExamDate: { gte: dateOnly(today), lte: dateOnly(addDays(today, 7)) } } }),
    settingsResolver(["office.weeklyOff"]),
  ]);

  const leadIds = [...rows.map((row) => row.application.originatingLeadId), ...inScope.map((row) => row.application.originatingLeadId)]
    .filter((id): id is string => Boolean(id));
  const attention = await attentionByLead([...new Set(leadIds)]);
  const needAttention = inScope.filter((row) => {
    const flags = row.application.originatingLeadId ? attention.get(row.application.originatingLeadId) : undefined;
    return Boolean(flags && (flags.parent || flags.urgent));
  }).length;

  const ielts = courses.find((course) => course.courseType === "IELTS")?._count._all ?? 0;
  const pte = courses.find((course) => course.courseType === "PTE")?._count._all ?? 0;
  return {
    today,
    count: ielts + pte, ielts, pte, pageSize, needAttention, examsSoon,
    students: rows.map(({ dailyRecords, progressLogs, mockTests, startDate, endDate, finalExamDate, targetScore, application, ...row }) => {
      const start = dateKey(startDate);
      const end = dateKey(endDate);
      const sprint = sprintDays(start, settingsFor(row.branchId)["office.weeklyOff"]);
      const present = dailyRecords.filter((record) => record.attendance === "PRESENT").length;
      const absent = dailyRecords.filter((record) => record.attendance === "ABSENT").length;
      // A day marked "no class" (OFF) counts like the weekly off day. Records exist only on working days up to today.
      const noClass = dailyRecords.length - present - absent;
      // Attendance counts every working day that has passed (up to today), not only the marked ones:
      // a day nobody marked is not a day the student attended.
      const workingSoFar = sprint.filter((day) => !day.off && day.date <= today).length - noClass;
      const flags = application.originatingLeadId ? attention.get(application.originatingLeadId) : undefined;
      const mocks = mockTests.map((mock) => ({
        id: mock.id, testDate: dateKey(mock.testDate), courseType: mock.courseType, note: mock.note,
        listening: Number(mock.listening), reading: Number(mock.reading), writing: Number(mock.writing), speaking: Number(mock.speaking), overall: Number(mock.overall),
      }));
      const attendance = new Map(dailyRecords.flatMap((record) =>
        "recordDate" in record ? [[dateKey(record.recordDate), {
          attendance: record.attendance, deliveryMode: record.deliveryMode, studyMode: record.studyMode,
          disciplineFlag: record.disciplineFlaggedAt !== null, disciplineNote: record.disciplineNote,
        }] as const] : []));
      const progress = new Map((progressLogs || []).map(({ recordDate, ...record }) => [dateKey(recordDate), record]));
      const readiness = [...(progressLogs || [])].reverse().find((log) => log.estimatedDaysToTest !== null)?.estimatedDaysToTest ?? null;
      return {
        ...row,
        applicationCode: application.applicationCode, applicationStatus: application.status, clientId: application.clientId, leadId: application.originatingLeadId,
        studentName: [application.client.givenName, application.client.middleName, application.client.surname].filter(Boolean).join(" "),
        startDate: start, endDate: end, finalExamDate: finalExamDate && dateKey(finalExamDate), targetScore: num(targetScore),
        sprint: sprintState(start, end, today),
        attendancePercent: workingSoFar ? Math.round((present / workingSoFar) * 100) : null,
        present,
        workingSoFar,
        absences: absent,
        noClass,
        unmarked: Math.max(0, workingSoFar - present - absent),
        parentContactOpen: flags?.parent ?? 0,
        urgentPrepOpen: (flags?.urgent ?? 0) > 0,
        latestMock: mocks[0] ?? null,
        mockTests: includeDays ? mocks : [],
        readiness,
        progressTimeline: (progressLogs || []).map(({ recordDate, ...log }) => ({ date: dateKey(recordDate), ...log })),
        days: includeDays ? sprint.map((day) => ({
          ...day, attendance: attendance.get(day.date) ?? null, progress: progress.get(day.date) ?? null,
        })) : [],
      };
    }),
  };
}

/**
 * "Today's class" (teacher's quick marking): every sprint running today, with today's record and
 * the modes used last, so attendance is one tap per student. Admin: the branch's sprints.
 */
export async function loadToday(actor: Actor, branchIds: string[] | null) {
  const today = istDay(new Date());
  const [settingsFor, rows] = await Promise.all([
    settingsResolver(["office.weeklyOff"]),
    prisma.teachingEnrollment.findMany({
      where: { ...teachingScope(actor, branchIds), status: { not: "CANCELLED" }, startDate: { lte: dateOnly(today) }, endDate: { gte: dateOnly(today) } },
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      take: 200,
      select: {
        id: true, courseType: true, startDate: true, endDate: true, finalExamDate: true, branchId: true,
        branch: { select: { name: true, isActive: true } }, teacher: { select: { name: true } },
        application: { select: { applicationCode: true, status: true, originatingLeadId: true, client: { select: { givenName: true, middleName: true, surname: true } } } },
        dailyRecords: {
          orderBy: { recordDate: "desc" },
          select: { recordDate: true, attendance: true, deliveryMode: true, studyMode: true, disciplineFlaggedAt: true },
        },
      },
    }),
  ]);
  const attention = await attentionByLead(rows.map((row) => row.application.originatingLeadId).filter((id): id is string => Boolean(id)));

  return {
    today,
    students: rows.map((row) => {
      const start = dateKey(row.startDate);
      const todayRecord = row.dailyRecords.find((record) => dateKey(record.recordDate) === today) ?? null;
      // Earlier working days nobody marked: they can only be set to "no class" now.
      const marked = new Set(row.dailyRecords.map((record) => dateKey(record.recordDate)));
      const missedDays = sprintDays(start, settingsFor(row.branchId)["office.weeklyOff"])
        .filter((day) => !day.off && day.date < today && !marked.has(day.date)).map((day) => day.date);
      const last = row.dailyRecords[0] ?? null;
      const flags = row.application.originatingLeadId ? attention.get(row.application.originatingLeadId) : undefined;
      return {
        id: row.id,
        studentName: [row.application.client.givenName, row.application.client.middleName, row.application.client.surname].filter(Boolean).join(" ") || "Unnamed student",
        applicationCode: row.application.applicationCode,
        courseType: row.courseType,
        teacher: row.teacher.name,
        branchName: row.branch.name,
        writable: row.branch.isActive,
        day: sprintState(start, dateKey(row.endDate), today).day,
        offDay: settingsFor(row.branchId)["office.weeklyOff"].includes(weekday(today)),
        finalExamDate: row.finalExamDate && dateKey(row.finalExamDate),
        record: todayRecord && { attendance: todayRecord.attendance, deliveryMode: todayRecord.deliveryMode, studyMode: todayRecord.studyMode, disciplineFlag: todayRecord.disciplineFlaggedAt !== null },
        modes: { deliveryMode: last?.deliveryMode ?? ("OFFLINE" as const), studyMode: last?.studyMode ?? ("GROUP" as const) },
        absences: row.dailyRecords.filter((record) => record.attendance === "ABSENT").length,
        missedDays,
        needsAttention: Boolean(flags && (flags.parent || flags.urgent)),
        urgentPrep: (flags?.urgent ?? 0) > 0,
      };
    }),
  };
}
