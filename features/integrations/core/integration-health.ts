import "server-only";

import { prisma } from "@/lib/prisma";
import { notify, resolveNotification } from "@/lib/notifications/notify";
import { providerLabel } from "@/features/branch-integrations/provider-config";

const dedupeKey = (endpointId: string) => `integration:${endpointId}`;

/**
 * An integration call failed (expired token, provider down...). The error shows on the
 * integrations page; admins are notified ONCE when it goes from healthy to failing (later
 * failures only refresh the message, so nobody gets a notification per webhook).
 */
export async function reportIntegrationProblem(endpointId: string, message: string) {
  const now = new Date();
  const text = message.slice(0, 300);

  const firstFailure = await prisma.branchIntegrationEndpoint.updateMany({
    where: { id: endpointId, lastError: null },
    data: { lastError: text, lastErrorAt: now },
  });

  if (firstFailure.count === 0) {
    await prisma.branchIntegrationEndpoint.updateMany({ where: { id: endpointId }, data: { lastError: text, lastErrorAt: now } });
    return;
  }

  const endpoint = await prisma.branchIntegrationEndpoint.findUnique({
    where: { id: endpointId },
    select: { displayName: true, provider: true, branchId: true, branch: { select: { name: true } } },
  });
  if (!endpoint) return;

  await notify(prisma, {
    event: "INTEGRATION_FAILING",
    title: `${providerLabel(endpoint.provider)} needs attention`,
    message: text,
    branchId: endpoint.branchId,
    context: { branchName: endpoint.branch.name, detail: endpoint.displayName },
    link: "/settings/integrations",
    entity: { type: "BranchIntegrationEndpoint", id: endpointId },
    dedupeKey: dedupeKey(endpointId),
  });
}

/** The integration works again: clear its error and everyone's "needs attention" notification. */
export async function clearIntegrationProblem(endpointId: string) {
  const cleared = await prisma.branchIntegrationEndpoint.updateMany({
    where: { id: endpointId, lastError: { not: null } },
    data: { lastError: null, lastErrorAt: null },
  });
  if (cleared.count > 0) await resolveNotification(prisma, dedupeKey(endpointId));
}
