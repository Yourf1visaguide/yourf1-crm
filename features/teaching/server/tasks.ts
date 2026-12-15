import "server-only";

import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { isAdmin } from "@/lib/auth/admin-guard";
import { assertBranchWritable, assertCanAccessBranch } from "@/lib/auth/branch-access";
import { leadProfileLink } from "@/features/client-profile/links";
import { normalizePhone } from "@/lib/phone/normalize-phone";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/prisma/generated/prisma/client";
import type { ROLES } from "@/prisma/generated/prisma/enums";

/**
 * Teaching tasks (Action Center → Teaching):
 *  - Reception tasks (call the parents after 2 absences in a row / a discipline flag; collect the exam
 *    fee) are a shared list for the RECEPTION TEAM of the student's branch: every active receptionist
 *    whose primary branch it is sees them, gets the alert, and any of them can mark one done. Each task
 *    still has one assignee (the least busy) so someone is clearly responsible.
 *  - "Urgent prep" from Filing belongs to the student's teacher only.
 *  - Admin sees everything.
 */
export const teachingTaskTypes = ["TEACHING_PARENT_CONTACT", "PAYMENT_COLLECTION", "TEACHING_URGENT_PREP"] as const;
export const teachingTaskEntities = ["TeachingAbsence", "TeachingDiscipline", "TeachingExam", "TeachingUrgentPrep"] as const;
const openStatuses = ["OPEN", "IN_PROGRESS"] as const;

type Actor = { id: string; roles: ROLES[]; branchId: string | null };
const RECEPTION_TASK_TYPES = ["TEACHING_PARENT_CONTACT", "PAYMENT_COLLECTION"] as const;
type ReceptionEntity = Exclude<(typeof teachingTaskEntities)[number], "TeachingUrgentPrep">;

/** Open teaching tasks in these branches (null = every branch). */
export function teachingTaskWhere(branchIds: string[] | null) {
  return {
    type: { in: [...teachingTaskTypes] }, entityType: { in: [...teachingTaskEntities] },
    status: { in: [...openStatuses] },
    ...(branchIds === null ? {} : { branchId: { in: branchIds } }),
  } satisfies Prisma.TaskWhereInput;
}

/** Which Teaching tasks this person sees: Admin all; Reception the team list of their primary branch; everyone their own. */
export function teachingTaskVisibility(actor: Actor): Prisma.TaskWhereInput {
  if (isAdmin(actor.roles)) return {};
  const own: Prisma.TaskWhereInput = { assigneeId: actor.id };
  if (!actor.roles.includes("RECEPTION") || !actor.branchId) return own;
  return { OR: [own, { type: { in: [...RECEPTION_TASK_TYPES] }, branchId: actor.branchId }] };
}

/** Active staff with this role whose PRIMARY branch is this one (Teaching alerts go to the home team only). */
export async function branchTeam(db: Prisma.TransactionClient, branchId: string, role: "RECEPTION" | "FILING") {
  const users = await db.user.findMany({
    where: { roles: { has: role }, isActive: true, branchId, branch: { isActive: true }, employee: { employmentStatus: "ACTIVE" } },
    select: { id: true },
  });
  return users.map((user) => user.id);
}

/** Every active receptionist whose PRIMARY branch is this one (owner's rule: alert every one of them). */
export function receptionTeam(db: Prisma.TransactionClient, branchId: string) {
  return branchTeam(db, branchId, "RECEPTION");
}

/** The active receptionist of the branch with the fewest open teaching tasks (spreads the work). */
async function pickReceptionist(tx: Prisma.TransactionClient, branchId: string) {
  const receptionists = await tx.user.findMany({
    where: { roles: { has: "RECEPTION" }, isActive: true, branchId, branch: { isActive: true },
      employee: { employmentStatus: "ACTIVE" } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, _count: { select: { tasksAssigned: { where: { type: { in: [...teachingTaskTypes] }, status: { in: [...openStatuses] } } } } } },
  });
  return receptionists.sort((a, b) => a._count.tasksAssigned - b._count.tasksAssigned)[0]?.id ?? null;
}

/**
 * Keep one Reception task per event. Completed actions remain as history even if the record is
 * corrected. Returns the tasks created or re-opened now (to alert the reception team).
 */
export async function syncTeachingTasks(
  tx: Prisma.TransactionClient,
  context: { enrollmentId: string; branchId: string; leadId: string; actorId: string },
  type: ReceptionEntity,
  events: ReadonlyMap<string, string>,
) {
  const prefix = context.enrollmentId + ":";
  const tasks = await tx.task.findMany({
    where: { entityType: type, entityId: { startsWith: prefix } },
    select: { id: true, entityId: true, status: true },
  });
  const exam = type === "TeachingExam";
  const existing = new Map(tasks.map((task) => [task.entityId, task]));
  const created: { assigneeId: string; title: string }[] = [];
  for (const task of tasks) {
    if ((task.status === "OPEN" || task.status === "IN_PROGRESS") && !events.has(task.entityId!.slice(prefix.length))) {
      await tx.task.updateMany({
        where: { id: task.id, status: { in: [...openStatuses] } },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });
    }
  }
  for (const [key, title] of events) {
    const entityId = prefix + key;
    const task = existing.get(entityId);
    if (task?.status === "CANCELLED") {
      // The same event happened again (e.g. flagged again): open it again and alert again.
      const assigneeId = (await pickReceptionist(tx, context.branchId)) ?? context.actorId;
      await tx.task.update({ where: { id: task.id }, data: { status: "OPEN", cancelledAt: null, title, assigneeId } });
      created.push({ assigneeId, title });
    }
    if (task) continue;
    const assigneeId = (await pickReceptionist(tx, context.branchId)) ?? context.actorId;
    await tx.task.create({
      data: { type: exam ? "PAYMENT_COLLECTION" : "TEACHING_PARENT_CONTACT", title, priority: "HIGH",
        entityType: type, entityId, assigneeId, createdById: context.actorId,
        branchId: context.branchId, leadId: context.leadId },
    });
    created.push({ assigneeId, title });
  }
  return created;
}

export async function loadTeachingTasks(actor: Actor, branchIds: string[] | null) {
  const admin = isAdmin(actor.roles);
  const rows = await prisma.task.findMany({
    where: { ...teachingTaskWhere(branchIds), ...teachingTaskVisibility(actor) }, take: 200, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: {
      id: true, title: true, type: true, description: true, entityId: true, assigneeId: true,
      assignee: { select: { name: true } }, branch: { select: { isActive: true } },
      lead: { select: { id: true, client: {
        select: { id: true, givenName: true, surname: true, familyMembers: {
          where: { relationship: { in: ["FATHER", "MOTHER"] }, phone: { not: null } }, select: { id: true, relationship: true, phone: true },
        } },
      } } },
    },
  });
  return rows.map((task) => {
    const client = task.lead?.client;
    const urgent = task.type === "TEACHING_URGENT_PREP";
    const enrollmentId = task.entityId?.split(":")[0] ?? null;
    return {
      id: task.id,
      title: task.title,
      kind: urgent ? ("urgent_prep" as const) : task.type === "TEACHING_PARENT_CONTACT" ? ("parent_contact" as const) : ("exam_fee" as const),
      note: task.description,
      parentContact: task.type === "TEACHING_PARENT_CONTACT",
      student: [client?.givenName, client?.surname].filter(Boolean).join(" "),
      // The teacher opens the student's sprint; Reception opens the client profile.
      link: urgent && enrollmentId ? "/teaching?student=" + enrollmentId : client && task.lead ? leadProfileLink(client.id, task.lead.id) : null,
      // Reception tasks belong to the team; only Admin needs to see who they were given to.
      assignee: admin && task.assigneeId !== actor.id ? task.assignee.name : null,
      canComplete: task.branch.isActive,
      contacts: task.type === "TEACHING_PARENT_CONTACT" && task.branch.isActive ? (client?.familyMembers ?? []).flatMap((parent) => {
        const phone = normalizePhone(parent.phone);
        const label = parent.relationship === "FATHER" ? "Father" : "Mother";
        return phone ? [{ id: parent.id, label, href: "https://wa.me/" + phone.slice(1) }] : [];
      }) : [],
    };
  });
}

/** "Mark done": only the person it belongs to, or Admin. */
export async function completeTeachingTask(actor: Actor & { branchId: string | null; branchAccesses: { branchId: string }[] }, id: string) {
  return prisma.$transaction(async (tx) => {
    const task = await tx.task.findFirst({
      where: { id, ...teachingTaskWhere(null), ...teachingTaskVisibility(actor) },
      select: { branchId: true, type: true, lead: { select: { clientId: true } } },
    });
    if (!task) throw new ApiError("NOT_FOUND", "Teaching action not found.", 404);
    assertCanAccessBranch(actor, task.branchId);
    await assertBranchWritable(task.branchId, tx);
    const result = await tx.task.updateMany({
      where: { id, ...teachingTaskWhere([task.branchId]) }, data: { status: "COMPLETED", completedAt: new Date() },
    });
    if (result.count && task.lead) await writeAudit(tx, { actorId: actor.id, action: "TEACHING_TASK_COMPLETED", entityType: "Client",
      entityId: task.lead.clientId, branchId: task.branchId, metadata: { taskId: id, taskType: task.type } });
    return { completed: result.count === 1 };
  });
}
