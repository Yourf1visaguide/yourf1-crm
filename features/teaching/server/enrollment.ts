import "server-only";

import type { z } from "zod";
import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { isAdmin } from "@/lib/auth/admin-guard";
import { assertBranchWritable, assertCanAccessBranch, getAccessibleBranchIds, hasPermission } from "@/lib/auth/branch-access";
import type { Permission } from "@/lib/auth/permissions";
import type { requirePermission } from "@/lib/auth/require-permission";
import { notify, notificationTransaction } from "@/lib/notifications/notify";
import { prisma } from "@/lib/prisma";
import { requireProfileAccess } from "@/features/client-profile/server/profile-access";
import { FINISHED_APPLICATION_STATUSES } from "@/features/client-profile/rules";

import { addDays, istDay } from "@/lib/work-time/calendar";
import { leadProfileLink } from "@/features/client-profile/links";

import { sprintEnd } from "../calendar";
import { START_DATE_FUTURE_DAYS, START_DATE_PAST_DAYS, STOP_REASONS, type enrollmentInput, type sprintStatusInput, type urgentPrepInput } from "../schemas";
import { dateKey, dateOnly, teachingScope } from "./roster";

const OPEN_TASK = ["OPEN", "IN_PROGRESS"] as const;
const nameOf = (client: { givenName: string | null; surname: string | null }) => [client.givenName, client.surname].filter(Boolean).join(" ") || "A student";

/** Day 1 limits: at most 7 days back (late entry), at most 60 days ahead, never before the conversion. */
function startDateLimits(registeredAt: Date | null | undefined) {
  const today = istDay(new Date());
  const converted = registeredAt ? istDay(registeredAt) : null;
  const min = [addDays(today, -START_DATE_PAST_DAYS), converted].filter((day): day is string => Boolean(day)).sort().at(-1) as string;
  return { min, max: addDays(today, START_DATE_FUTURE_DAYS), today };
}

function assertStartDate(startDate: string, limits: { min: string; max: string }) {
  if (startDate < limits.min || startDate > limits.max) {
    throw new ApiError("BAD_REQUEST", `Choose a start date between ${limits.min} and ${limits.max}.`, 400);
  }
}

function availableTeachers(branchId: string) {
  return {
    roles: { has: "TEACHER" as const },
    isActive: true,
    employee: { employmentStatus: "ACTIVE" as const },
    OR: [{ branchId, branch: { isActive: true } }, { branch: { isActive: true }, branchAccesses: { some: { branchId } } }],
  };
}

async function eligibleApplication(clientId: string, leadId: string, permission: Permission = "TEACHING_ASSIGN") {
  const { actor, visibleLeads } = await requireProfileAccess(clientId, permission);
  const lead = visibleLeads.find((item) => item.id === leadId);
  const application = lead?.originatedApplication;
  if (!lead || lead.status !== "CONVERTED" || application?.type !== "STUDY" ||
      FINISHED_APPLICATION_STATUSES.some((status) => status === application.status)) {
    throw new ApiError("NOT_FOUND", "An open converted study application is required.", 404);
  }
  return { actor, application };
}

export async function getEnrollmentOptions(clientId: string, leadId: string) {
  const { actor, application } = await eligibleApplication(clientId, leadId);
  const row = await prisma.application.findUniqueOrThrow({
    where: { id: application.id },
    select: { branchId: true, registration: { select: { registeredAt: true } }, teachingEnrollment: { select: {
      teacherId: true, teacher: { select: { name: true } }, startDate: true, courseType: true, status: true, stopReason: true,
      _count: { select: { dailyRecords: true } },
    } } },
  });
  assertCanAccessBranch(actor, row.branchId);
  const existing = row.teachingEnrollment;
  // Change teacher / dates / course: Reception + Admin (owner's rule, 15 Dec).
  const canChange = Boolean(existing && existing.status !== "CANCELLED" && hasPermission(actor.roles, "TEACHING_REASSIGN"));
  const teachers = existing && !canChange ? [] : await prisma.user.findMany({
    where: availableTeachers(row.branchId), orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true },
  });
  return {
    teachers,
    existing: existing && {
      teacherId: existing.teacherId, teacher: existing.teacher, startDate: dateKey(existing.startDate), courseType: existing.courseType,
      stopped: existing.status === "CANCELLED", stopReason: existing.stopReason, attendanceMarked: existing._count.dailyRecords > 0,
    },
    canChange,
    startDate: startDateLimits(row.registration?.registeredAt),
  };
}

export async function assignTeacher(clientId: string, leadId: string, input: z.infer<typeof enrollmentInput>) {
  const { actor, application } = await eligibleApplication(clientId, leadId);
  return notificationTransaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Application" WHERE id = ${application.id} FOR UPDATE`;
    const row = await tx.application.findUniqueOrThrow({
      where: { id: application.id },
      select: { branchId: true, type: true, status: true, client: { select: { givenName: true, surname: true } }, teachingEnrollment: { select: { id: true } },
        registration: { select: { registeredAt: true } } },
    });
    assertCanAccessBranch(actor, row.branchId);
    await assertBranchWritable(row.branchId, tx);
    if (row.type !== "STUDY" || FINISHED_APPLICATION_STATUSES.some((status) => status === row.status)) {
      throw new ApiError("BAD_REQUEST", "This application is no longer eligible for Teaching.", 400);
    }
    if (row.teachingEnrollment) throw new ApiError("CONFLICT", "A teacher has already been assigned.", 409);
    assertStartDate(input.startDate, startDateLimits(row.registration?.registeredAt));
    const teacher = await tx.user.findFirst({ where: { id: input.teacherId, ...availableTeachers(row.branchId) }, select: { id: true } });
    if (!teacher) throw new ApiError("BAD_REQUEST", "Select an active teacher who can access this branch.", 400);
    const enrollment = await tx.teachingEnrollment.create({
      data: { applicationId: application.id, branchId: row.branchId, teacherId: teacher.id, courseType: input.courseType,
        startDate: dateOnly(input.startDate), endDate: dateOnly(sprintEnd(input.startDate)) },
      select: { id: true },
    });
    const studentName = [row.client.givenName, row.client.surname].filter(Boolean).join(" ");
    await writeAudit(tx, { actorId: actor.id, action: "TEACHING_ASSIGNED", entityType: "Client", entityId: clientId,
      branchId: row.branchId, metadata: { enrollmentId: enrollment.id, courseType: input.courseType, startDate: input.startDate } });
    await notify(tx, { event: "TEACHING_ASSIGNED", title: "Student assigned to Teaching",
      message: studentName + " was assigned for " + input.courseType + " preparation.", branchId: row.branchId,
      actorId: actor.id, assigneeIds: [teacher.id], link: "/teaching?student=" + enrollment.id,
      entity: { type: "Client", id: clientId } });
    return enrollment;
  });
}

/**
 * Change the teacher, start date or course (Reception + Admin, owner's rule 15 Dec).
 *  - Teacher: any time while the sprint runs. The new teacher gets the student with all history
 *    (attendance, mock tests, private logs) and any open urgent prep; the old teacher loses access.
 *  - Start date / course: only before any attendance is marked (the 10 days cannot shift afterwards).
 */
export async function updateEnrollment(clientId: string, leadId: string, input: z.infer<typeof enrollmentInput>) {
  const { actor, application } = await eligibleApplication(clientId, leadId, "TEACHING_REASSIGN");
  return notificationTransaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "TeachingEnrollment" WHERE "applicationId" = ${application.id} FOR UPDATE`;
    const row = await tx.teachingEnrollment.findUnique({
      where: { applicationId: application.id },
      select: {
        id: true, branchId: true, teacherId: true, courseType: true, startDate: true, status: true, teacher: { select: { name: true } },
        _count: { select: { dailyRecords: true } },
        application: { select: { client: { select: { givenName: true, surname: true } }, registration: { select: { registeredAt: true } } } },
      },
    });
    if (!row) throw new ApiError("NOT_FOUND", "No teacher has been assigned yet.", 404);
    assertCanAccessBranch(actor, row.branchId);
    await assertBranchWritable(row.branchId, tx);
    if (row.status === "CANCELLED") throw new ApiError("BAD_REQUEST", "This sprint was stopped. Admin can resume it first.", 400);

    const start = dateKey(row.startDate);
    const teacherChanged = input.teacherId !== row.teacherId;
    const startChanged = input.startDate !== start;
    const courseChanged = input.courseType !== row.courseType;
    if (!teacherChanged && !startChanged && !courseChanged) return { id: row.id, changed: false };
    if ((startChanged || courseChanged) && row._count.dailyRecords > 0) {
      throw new ApiError("BAD_REQUEST", "Attendance is already marked, so the start date and course can no longer change. You can still change the teacher.", 400);
    }
    if (startChanged) assertStartDate(input.startDate, startDateLimits(row.application.registration?.registeredAt));
    const teacher = teacherChanged
      ? await tx.user.findFirst({ where: { id: input.teacherId, ...availableTeachers(row.branchId) }, select: { id: true, name: true } })
      : { id: row.teacherId, name: row.teacher.name };
    if (!teacher) throw new ApiError("BAD_REQUEST", "Select an active teacher who can access this branch.", 400);

    await tx.teachingEnrollment.update({
      where: { id: row.id },
      data: { teacherId: teacher.id, courseType: input.courseType,
        ...(startChanged ? { startDate: dateOnly(input.startDate), endDate: dateOnly(sprintEnd(input.startDate)) } : {}) },
    });
    // An open urgent prep from Filing goes with the student to the new teacher.
    if (teacherChanged) {
      await tx.task.updateMany({
        where: { type: "TEACHING_URGENT_PREP", entityType: "TeachingUrgentPrep", entityId: { startsWith: row.id + ":" }, status: { in: [...OPEN_TASK] } },
        data: { assigneeId: teacher.id },
      });
    }
    await writeAudit(tx, { actorId: actor.id, action: "TEACHING_SPRINT_UPDATED", entityType: "Client", entityId: clientId, branchId: row.branchId,
      metadata: { enrollmentId: row.id,
        ...(teacherChanged ? { fromTeacher: row.teacher.name, toTeacher: teacher.name } : {}),
        ...(startChanged ? { fromStartDate: start, toStartDate: input.startDate } : {}),
        ...(courseChanged ? { fromCourse: row.courseType, toCourse: input.courseType } : {}) } });

    const student = nameOf(row.application.client);
    const changes = [
      teacherChanged ? `moved from ${row.teacher.name} to ${teacher.name}` : null,
      startChanged ? `now starts on ${input.startDate}` : null,
      courseChanged ? `course is now ${input.courseType}` : null,
    ].filter(Boolean).join(", ");
    await notify(tx, { event: "TEACHING_SPRINT_CHANGED", title: teacherChanged ? "Teacher changed" : "Teaching sprint changed",
      message: `${student}: ${changes}.`, branchId: row.branchId, actorId: actor.id,
      assigneeIds: [teacher.id, ...(teacherChanged ? [row.teacherId] : [])],
      link: "/teaching?student=" + row.id, entity: { type: "Client", id: clientId } });
    return { id: row.id, changed: true };
  });
}

/**
 * "Stop sprint" (the student's teacher or Admin) and "Resume" (Admin only), owner's rule 15 Dec.
 * Stopping cancels the open parent-call and urgent prep tasks; an exam-fee task stays (the exam is
 * still booked). The teacher, the student's counsellor and Admin are told.
 */
export async function setSprintStatus(actor: Awaited<ReturnType<typeof requirePermission>>, id: string, input: z.infer<typeof sprintStatusInput>) {
  if (input.action === "resume" && !isAdmin(actor.roles)) throw new ApiError("FORBIDDEN", "Only Admin can resume a stopped sprint.", 403);
  return notificationTransaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "TeachingEnrollment" WHERE id = ${id} FOR UPDATE`;
    const row = await tx.teachingEnrollment.findFirst({
      where: { id, ...teachingScope(actor, getAccessibleBranchIds(actor)) },
      select: {
        branchId: true, status: true, teacherId: true,
        application: { select: { clientId: true, status: true, client: { select: { givenName: true, surname: true } },
          originatingLead: { select: { assignments: { where: { endedAt: null, type: "COUNSELLING" }, select: { assignedToId: true } } } } } },
      },
    });
    if (!row) throw new ApiError("NOT_FOUND", "Teaching enrollment not found.", 404);
    await assertBranchWritable(row.branchId, tx);
    const student = nameOf(row.application.client);
    const clientId = row.application.clientId;

    if (input.action === "stop") {
      if (row.status === "CANCELLED") throw new ApiError("BAD_REQUEST", "This sprint is already stopped.", 400);
      const reason = STOP_REASONS[input.reason];
      const note = input.note?.trim();
      await tx.teachingEnrollment.update({ where: { id }, data: { status: "CANCELLED", stoppedAt: new Date(), stopReason: note ? `${reason}: ${note}` : reason } });
      await tx.task.updateMany({
        where: { type: { in: ["TEACHING_PARENT_CONTACT", "TEACHING_URGENT_PREP"] }, entityId: { startsWith: id + ":" }, status: { in: [...OPEN_TASK] } },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });
      await writeAudit(tx, { actorId: actor.id, action: "TEACHING_SPRINT_STOPPED", entityType: "Client", entityId: clientId, branchId: row.branchId,
        metadata: { enrollmentId: id, reason } });
      const counsellors = row.application.originatingLead?.assignments.map((assignment) => assignment.assignedToId) ?? [];
      await notify(tx, { event: "TEACHING_SPRINT_CHANGED", title: "Language sprint stopped", message: `${student}: ${reason}.`,
        branchId: row.branchId, actorId: actor.id, assigneeIds: [row.teacherId, ...counsellors],
        link: "/teaching?student=" + id, entity: { type: "Client", id: clientId } });
      return { stopped: true };
    }

    if (row.status !== "CANCELLED") throw new ApiError("BAD_REQUEST", "This sprint is not stopped.", 400);
    if (FINISHED_APPLICATION_STATUSES.some((status) => status === row.application.status)) throw new ApiError("BAD_REQUEST", "This application is closed.", 400);
    await tx.teachingEnrollment.update({ where: { id }, data: { status: "ACTIVE", stoppedAt: null, stopReason: null } });
    await writeAudit(tx, { actorId: actor.id, action: "TEACHING_SPRINT_RESUMED", entityType: "Client", entityId: clientId, branchId: row.branchId,
      metadata: { enrollmentId: id } });
    await notify(tx, { event: "TEACHING_SPRINT_CHANGED", title: "Language sprint resumed", message: `${student}'s sprint was resumed.`,
      branchId: row.branchId, actorId: actor.id, assigneeIds: [row.teacherId],
      link: "/teaching?student=" + id, entity: { type: "Client", id: clientId } });
    return { stopped: false };
  });
}

/**
 * Filing → Teaching "Urgent prep" (owner: when the language score is the only thing blocking the
 * file). One open ping per student: a task for the teacher (Action Center → Teaching) + an urgent
 * notification to the teacher and Admin.
 */
export async function sendUrgentPrep(clientId: string, leadId: string, input: z.infer<typeof urgentPrepInput>) {
  const { actor, visibleLeads } = await requireProfileAccess(clientId, "TEACHING_URGENT_PREP");
  const lead = visibleLeads.find((item) => item.id === leadId);
  const applicationId = lead?.status === "CONVERTED" ? lead.originatedApplication?.id : null;
  if (!lead || !applicationId) throw new ApiError("NOT_FOUND", "An open converted application is required.", 404);

  return notificationTransaction(async (tx) => {
    const enrollment = await tx.teachingEnrollment.findUnique({
      where: { applicationId },
      select: { id: true, branchId: true, teacherId: true, status: true, application: { select: { status: true, client: { select: { givenName: true, surname: true } } } } },
    });
    if (!enrollment || enrollment.status === "CANCELLED") throw new ApiError("BAD_REQUEST", "Assign a teacher to this student first.", 400);
    if (FINISHED_APPLICATION_STATUSES.some((status) => status === enrollment.application.status)) throw new ApiError("BAD_REQUEST", "This application is closed.", 400);
    assertCanAccessBranch(actor, enrollment.branchId);
    await assertBranchWritable(enrollment.branchId, tx);

    const open = await tx.task.findFirst({
      where: { type: "TEACHING_URGENT_PREP", entityType: "TeachingUrgentPrep", entityId: { startsWith: enrollment.id + ":" }, status: { in: ["OPEN", "IN_PROGRESS"] } },
      select: { id: true },
    });
    if (open) throw new ApiError("CONFLICT", "An urgent prep request is already open for this student.", 409);

    const note = input.note.trim();
    const studentName = [enrollment.application.client.givenName, enrollment.application.client.surname].filter(Boolean).join(" ") || "A student";
    const task = await tx.task.create({
      data: { type: "TEACHING_URGENT_PREP", title: `Urgent prep: ${studentName} is blocking file submission`, description: note, priority: "URGENT",
        entityType: "TeachingUrgentPrep", entityId: `${enrollment.id}:${Date.now()}`, assigneeId: enrollment.teacherId, createdById: actor.id,
        branchId: enrollment.branchId, leadId },
      select: { id: true },
    });
    await writeAudit(tx, { actorId: actor.id, action: "TEACHING_URGENT_PREP_SENT", entityType: "Client", entityId: clientId,
      branchId: enrollment.branchId, metadata: { enrollmentId: enrollment.id, taskId: task.id, reason: note } });
    await notify(tx, { event: "TEACHING_URGENT_PREP", title: "Urgent prep: student is blocking file submission",
      message: `${studentName}: ${note}`, branchId: enrollment.branchId, actorId: actor.id, assigneeIds: [enrollment.teacherId],
      link: "/teaching?student=" + enrollment.id, entity: { type: "Client", id: clientId } });
    return { taskId: task.id, link: leadProfileLink(clientId, leadId) };
  });
}
