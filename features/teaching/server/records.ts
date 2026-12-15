import "server-only";

import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { isAdmin } from "@/lib/auth/admin-guard";
import { assertBranchWritable, getAccessibleBranchIds } from "@/lib/auth/branch-access";
import type { requirePermission } from "@/lib/auth/require-permission";
import { notify, notificationTransaction } from "@/lib/notifications/notify";
import { settingsResolver } from "@/lib/settings/settings";
import { addDays, istDay, weekday } from "@/lib/work-time/calendar";
import type { Prisma } from "@/prisma/generated/prisma/client";
import { leadProfileLink } from "@/features/client-profile/links";
import { FINISHED_APPLICATION_STATUSES } from "@/features/client-profile/rules";

import { absenceAlerts } from "../calendar";
import { EXAM_DATE_FUTURE_DAYS, ieltsOverall, validScore, type RecordInput } from "../schemas";
import { dateKey, dateOnly, teachingScope } from "./roster";
import { branchTeam, receptionTeam, syncTeachingTasks } from "./tasks";

/**
 * Everything a teacher records on a sprint (owner's Teaching requirements):
 *  - attendance + Online/Offline + Group/Special attention, per day;
 *  - one-click discipline flag → Reception task + notification to call the parents;
 *  - 2 absences in a row → Reception task + notification;
 *  - private daily progress (teacher + Admin only, never in audit data);
 *  - mock test scores and the target score;
 *  - exam booking → notify the student's Counsellor, Reception and Filing + Reception "collect exam fee" task.
 */

type Actor = Awaited<ReturnType<typeof requirePermission>>;
type Tx = Prisma.TransactionClient;

const AUDIT_ACTION: Record<RecordInput["type"], string> = {
  attendance: "TEACHING_ATTENDANCE_RECORDED",
  discipline: "TEACHING_DISCIPLINE_FLAGGED",
  progress: "TEACHING_PROGRESS_RECORDED",
  mock: "TEACHING_MOCK_TEST_RECORDED",
  mock_delete: "TEACHING_MOCK_TEST_DELETED",
  target: "TEACHING_TARGET_SET",
  exam: "TEACHING_EXAM_BOOKED",
};

async function loadEntry(tx: Tx, actor: Actor, id: string) {
  await tx.$queryRaw`SELECT id FROM "TeachingEnrollment" WHERE id = ${id} FOR UPDATE`;
  const entry = await tx.teachingEnrollment.findFirst({
    where: { id, ...teachingScope(actor, getAccessibleBranchIds(actor)) },
    select: {
      branchId: true, startDate: true, endDate: true, status: true, courseType: true, finalExamDate: true, finalExamType: true,
      application: { select: {
        clientId: true, originatingLeadId: true, status: true,
        client: { select: { givenName: true, surname: true } },
        originatingLead: { select: { assignments: { where: { endedAt: null, type: "COUNSELLING" }, select: { assignedToId: true } } } },
      } },
    },
  });
  if (!entry) throw new ApiError("NOT_FOUND", "Teaching enrollment not found.", 404);
  await assertBranchWritable(entry.branchId, tx);
  const { originatingLeadId } = entry.application;
  if (!originatingLeadId || entry.status === "CANCELLED" || FINISHED_APPLICATION_STATUSES.some((status) => status === entry.application.status)) {
    throw new ApiError("BAD_REQUEST", "This enrollment is closed.", 400);
  }
  return { ...entry, leadId: originatingLeadId };
}

type Entry = Awaited<ReturnType<typeof loadEntry>>;

const studentName = (entry: Entry) => [entry.application.client.givenName, entry.application.client.surname].filter(Boolean).join(" ") || "A student";

/** The date must be a working day inside the sprint, up to today. */
function assertSprintDay(entry: Entry, date: string, weeklyOff: number[]) {
  const recordDate = dateOnly(date);
  if (recordDate < entry.startDate || recordDate > entry.endDate || date > istDay(new Date()) || weeklyOff.includes(weekday(date))) {
    throw new ApiError("BAD_REQUEST", "Choose a working date in the sprint, up to today.", 400);
  }
}

/**
 * Attendance and discipline flags are locked once the day is over (owner's rule, 15 Dec): a teacher
 * marks today only. Admin may still correct a past day (every change is in the audit log).
 * One exception (owner's rule, 15 Dec): a past day nobody marked may be set to "no class" (OFF), so
 * a missed day becomes an off day; it can never be made Present or Absent afterwards.
 */
function assertAttendanceOpen(actor: Actor, date: string, offOnUnmarkedDay = false) {
  if (date !== istDay(new Date()) && !isAdmin(actor.roles) && !offOnUnmarkedDay) {
    throw new ApiError("FORBIDDEN", "Attendance is locked after the day ends. A past day that was not marked can only be set to \"No class\"; ask Admin to correct anything else.", 403);
  }
}

/** Absence streaks and discipline flags → Reception tasks; the receptionist is notified of new ones. */
async function syncParentContact(tx: Tx, actor: Actor, id: string, entry: Entry, weeklyOff: number[]) {
  const days = await tx.teachingDailyRecord.findMany({ where: { enrollmentId: id }, select: { recordDate: true, attendance: true, disciplineFlaggedAt: true } });
  const context = { enrollmentId: id, branchId: entry.branchId, leadId: entry.leadId, actorId: actor.id };
  const alerts = absenceAlerts(dateKey(entry.startDate), weeklyOff, new Map(days.map((day) => [dateKey(day.recordDate), day.attendance])));
  const created = [
    ...(await syncTeachingTasks(tx, context, "TeachingAbsence", new Map(alerts.map((date) => [date, "Call parents: absent 2 days in a row"])))),
    ...(await syncTeachingTasks(tx, context, "TeachingDiscipline", new Map(days.filter((day) => day.disciplineFlaggedAt)
      .map((day) => [dateKey(day.recordDate), "Call parents: discipline flag"])))),
  ];
  await alertReceptionTeam(tx, actor, entry, created, `${studentName(entry)}: please contact the parents.`);
}

/** Every active receptionist whose primary branch is the student's branch gets the alert (owner's rule, 15 Dec). */
async function alertReceptionTeam(tx: Tx, actor: Actor, entry: Entry, tasks: { title: string }[], message: string) {
  if (tasks.length === 0) return;
  const team = await receptionTeam(tx, entry.branchId);
  for (const task of tasks) {
    await notify(tx, {
      event: "TEACHING_RECEPTION_ACTION", title: task.title, message,
      branchId: entry.branchId, actorId: actor.id, assigneeIds: team, assigneesOnly: true,
      link: leadProfileLink(entry.application.clientId, entry.leadId), entity: { type: "Client", id: entry.application.clientId },
    });
  }
}

/** The modes used last (a one-click flag on an unmarked day records the student as present). */
async function lastModes(tx: Tx, id: string) {
  const last = await tx.teachingDailyRecord.findFirst({ where: { enrollmentId: id }, orderBy: { recordDate: "desc" }, select: { deliveryMode: true, studyMode: true } });
  return { deliveryMode: last?.deliveryMode ?? ("OFFLINE" as const), studyMode: last?.studyMode ?? ("GROUP" as const) };
}

export async function saveTeachingRecord(actor: Actor, id: string, input: RecordInput) {
  const settingsFor = await settingsResolver(["office.weeklyOff"]);
  return notificationTransaction(async (tx) => {
    const entry = await loadEntry(tx, actor, id);
    const weeklyOff = settingsFor(entry.branchId)["office.weeklyOff"];
    const today = istDay(new Date());
    let auditDate: string | null = "date" in input ? input.date : null;

    switch (input.type) {
      case "attendance": {
        assertSprintDay(entry, input.date, weeklyOff);
        const key = { enrollmentId: id, recordDate: dateOnly(input.date) };
        const existing = await tx.teachingDailyRecord.findUnique({ where: { enrollmentId_recordDate: key }, select: { disciplineFlaggedAt: true } });
        const off = input.attendance === "OFF";
        assertAttendanceOpen(actor, input.date, off && !existing);
        // No class → no discipline flag that day.
        const flagged = input.disciplineFlag && !off;
        const data = { attendance: input.attendance, deliveryMode: input.deliveryMode, studyMode: input.studyMode, recordedById: actor.id,
          disciplineFlaggedAt: flagged ? existing?.disciplineFlaggedAt ?? new Date() : null, ...(flagged ? {} : { disciplineNote: null }) };
        await tx.teachingDailyRecord.upsert({ where: { enrollmentId_recordDate: key }, create: { ...key, ...data }, update: data });
        await syncParentContact(tx, actor, id, entry, weeklyOff);
        break;
      }
      case "discipline": {
        assertSprintDay(entry, input.date, weeklyOff);
        assertAttendanceOpen(actor, input.date);
        const key = { enrollmentId: id, recordDate: dateOnly(input.date) };
        const existing = await tx.teachingDailyRecord.findUnique({ where: { enrollmentId_recordDate: key }, select: { id: true, attendance: true, disciplineFlaggedAt: true } });
        if (input.flagged && existing?.attendance === "OFF") throw new ApiError("BAD_REQUEST", "There was no class that day. Mark the student present first.", 400);
        const flag = { disciplineFlaggedAt: input.flagged ? existing?.disciplineFlaggedAt ?? new Date() : null, disciplineNote: input.flagged ? input.note?.trim() || null : null };
        if (existing) await tx.teachingDailyRecord.update({ where: { id: existing.id }, data: { ...flag, recordedById: actor.id } });
        else if (input.flagged) await tx.teachingDailyRecord.create({ data: { ...key, ...(await lastModes(tx, id)), attendance: "PRESENT", recordedById: actor.id, ...flag } });
        await syncParentContact(tx, actor, id, entry, weeklyOff);
        break;
      }
      case "progress": {
        assertSprintDay(entry, input.date, weeklyOff);
        // One log per student per day. It belongs to the sprint, not to whoever wrote it: the
        // student's own teacher and Admin can both edit it (loadEntry already limits a teacher to
        // their own students). `teacherId` records who wrote it last.
        const key = { enrollmentId: id, recordDate: dateOnly(input.date) };
        const { strategyNotes, strongAreas, weakAreas, estimatedDaysToTest } = input;
        const data = { strategyNotes, strongAreas, weakAreas, estimatedDaysToTest, teacherId: actor.id };
        await tx.teacherDailyProgress.upsert({ where: { enrollmentId_recordDate: key }, create: { ...key, ...data }, update: data });
        break;
      }
      case "mock": {
        if (dateOnly(input.date) < entry.startDate || input.date > today) throw new ApiError("BAD_REQUEST", "The mock test date must be in the sprint, up to today.", 400);
        const sections = [input.listening, input.reading, input.writing, input.speaking] as [number, number, number, number];
        const overall = input.courseType === "IELTS" ? ieltsOverall(sections) : input.overall;
        if (overall === null || ![...sections, overall].every((value) => validScore(input.courseType, value))) {
          throw new ApiError("BAD_REQUEST", input.courseType === "IELTS" ? "IELTS bands are 0–9 in steps of 0.5." : "PTE scores are whole numbers from 10 to 90, including the overall score.", 400);
        }
        await tx.teachingMockTest.create({
          data: { enrollmentId: id, testDate: dateOnly(input.date), courseType: input.courseType, listening: input.listening, reading: input.reading,
            writing: input.writing, speaking: input.speaking, overall, note: input.note?.trim() || null, recordedById: actor.id },
        });
        break;
      }
      case "mock_delete": {
        const { count } = await tx.teachingMockTest.deleteMany({ where: { id: input.id, enrollmentId: id } });
        if (count === 0) throw new ApiError("NOT_FOUND", "Mock test not found.", 404);
        break;
      }
      case "target": {
        if (input.targetScore !== null && !validScore(entry.courseType, input.targetScore)) {
          throw new ApiError("BAD_REQUEST", entry.courseType === "IELTS" ? "An IELTS target is a band from 0 to 9 in steps of 0.5." : "A PTE target is a whole number from 10 to 90.", 400);
        }
        await tx.teachingEnrollment.update({ where: { id }, data: { targetScore: input.targetScore } });
        auditDate = null;
        break;
      }
      case "exam": {
        if (entry.finalExamType === input.courseType && entry.finalExamDate && dateKey(entry.finalExamDate) === input.date) return;
        if (input.date < today || input.date > addDays(today, EXAM_DATE_FUTURE_DAYS)) {
          throw new ApiError("BAD_REQUEST", "Choose an exam date from today up to one year ahead.", 400);
        }
        await tx.teachingEnrollment.update({ where: { id }, data: {
          finalExamDate: dateOnly(input.date), finalExamType: input.courseType, examBookedAt: new Date(), examBookedById: actor.id,
        } });
        const context = { enrollmentId: id, branchId: entry.branchId, leadId: entry.leadId, actorId: actor.id };
        const created = await syncTeachingTasks(tx, context, "TeachingExam", new Map([["fee", "Collect " + input.courseType + " exam fee"]]));
        // Owner's rule: the student's own Counsellor + the Reception and Filing team of the student's
        // (primary) branch.
        const counsellors = entry.application.originatingLead?.assignments.map((row) => row.assignedToId) ?? [];
        const [reception, filing] = await Promise.all([branchTeam(tx, entry.branchId, "RECEPTION"), branchTeam(tx, entry.branchId, "FILING")]);
        await notify(tx, { event: "TEACHING_EXAM_BOOKED", title: input.courseType + " exam booked",
          message: `${studentName(entry)} has the ${input.courseType} exam on ${input.date}.`, branchId: entry.branchId, actorId: actor.id,
          assigneeIds: [...counsellors, ...reception, ...filing], assigneesOnly: true,
          link: leadProfileLink(entry.application.clientId, entry.leadId), entity: { type: "Client", id: entry.application.clientId } });
        await alertReceptionTeam(tx, actor, entry, created, `${studentName(entry)} booked the ${input.courseType} exam. Collect and log the exam fee.`);
        break;
      }
    }

    // What changed, never the private notes or scores.
    await writeAudit(tx, { actorId: actor.id, branchId: entry.branchId, entityType: "Client", entityId: entry.application.clientId,
      action: AUDIT_ACTION[input.type],
      metadata: { enrollmentId: id, ...(auditDate ? { date: auditDate } : {}),
        ...(input.type === "exam" ? { exam: input.courseType } : {}),
        ...(input.type === "attendance" ? { attendance: input.attendance } : {}),
        ...(input.type === "discipline" ? { flagged: input.flagged } : {}) } });
  });
}
