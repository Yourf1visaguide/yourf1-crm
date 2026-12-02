import "server-only";

import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { notify } from "@/lib/notifications/notify";
import { prisma } from "@/lib/prisma";
import { generateRecordCode } from "@/lib/record-code";
import { requireEligibleAssignee } from "@/features/lead-work/server/lead-actions";

import { whyNewLeadBlocked } from "../rules";
import type { NewLeadInput } from "../schemas";
import { assertProfileWritable, requireProfileAccess } from "./profile-access";

/**
 * Re-enquiry: the client is back after the previous lead closed (rejected, cold, or converted with a
 * finished application). A NEW lead starts the whole journey again; the previous lead is never
 * reopened or changed, and the new one links to it. Reception + Admin (LEAD_CREATE).
 */
export async function startNewLead(clientId: string, input: NewLeadInput) {
  const { actor, client } = await requireProfileAccess(clientId, "LEAD_CREATE");
  assertProfileWritable(client);
  const branchId = client.branchId;
  if (!branchId) throw new ApiError("BAD_REQUEST", "This client has no branch yet. Ask an administrator.", 400);

  return prisma.$transaction(async (tx) => {
    // Lock the client: two people cannot start two new leads at the same moment.
    await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${clientId} FOR UPDATE`;

    const latest = await tx.lead.findFirst({
      where: { clientId },
      orderBy: { createdAt: "desc" },
      select: { id: true, leadCode: true, status: true, originatedApplication: { select: { status: true } } },
    });
    const blocked = whyNewLeadBlocked(latest ? { status: latest.status, applicationStatus: latest.originatedApplication?.status ?? null } : null);
    if (blocked) throw new ApiError("LEAD_STILL_ACTIVE", blocked, 409);

    const assignee = await requireEligibleAssignee(tx, input.assignedToId, input.assignmentType, branchId);
    const status = input.assignmentType === "TELECALLING" ? "TELECALLERASSIGNED" : "COUNSELORASSIGNED";

    const lead = await tx.lead.create({
      data: { leadCode: generateRecordCode("LEAD"), source: input.source, status, clientId, branchId, previousLeadId: latest?.id ?? null },
      select: { id: true, leadCode: true },
    });
    await tx.application.create({
      data: {
        applicationCode: generateRecordCode("APP"),
        clientId,
        branchId,
        type: input.applicationType,
        status: "INTAKE",
        preferredCountry: input.preferredCountry ?? null,
        originatingLeadId: lead.id,
      },
    });
    await tx.leadAssignment.create({
      data: { leadId: lead.id, assignedToId: assignee.id, assignedById: actor.id, type: input.assignmentType, note: "New lead (client returned)" },
    });
    await tx.leadStatusHistory.create({
      data: { leadId: lead.id, toStatus: status, changedById: actor.id, source: "USER", reason: `New lead, client returned: ${input.reason}`.slice(0, 500) },
    });

    await writeAudit(tx, {
      actorId: actor.id,
      action: "LEAD_CREATED",
      entityType: "Lead",
      entityId: lead.id,
      branchId,
      metadata: {
        leadCode: lead.leadCode,
        reEnquiry: true,
        previousLeadId: latest?.id ?? null,
        previousLeadCode: latest?.leadCode ?? null,
        previousStatus: latest?.status ?? null,
        assignedToId: assignee.id,
        assignmentType: input.assignmentType,
      },
    });

    const names = await tx.client.findUnique({ where: { id: clientId }, select: { givenName: true, surname: true } });
    const studentName = [names?.givenName, names?.surname].filter(Boolean).join(" ") || "A client";
    const context = { studentName, leadCode: lead.leadCode, branchName: client.branch?.name ?? null };
    const link = `/clients/${clientId}?lead=${lead.id}`;
    await notify(tx, {
      event: "LEAD_NEW",
      title: "Client is back: new lead",
      message: `${studentName} returned. A new lead was started.`,
      branchId,
      actorId: actor.id,
      context,
      link,
      entity: { type: "Lead", id: lead.id },
    });
    await notify(tx, {
      event: input.assignmentType === "TELECALLING" ? "LEAD_ASSIGNED_TELECALLING" : "LEAD_ASSIGNED_COUNSELLING",
      title: "New lead assigned",
      message: `${studentName} (returning client) has been assigned to you.`,
      branchId,
      assigneeIds: [assignee.id],
      actorId: actor.id,
      context,
      link,
      entity: { type: "Lead", id: lead.id },
    });
    return { leadId: lead.id, leadCode: lead.leadCode };
  });
}
