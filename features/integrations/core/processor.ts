import "server-only";

import { ZodError } from "zod";

import { prisma } from "@/lib/prisma";
import { getDecryptedIntegrationCredentials } from "@/features/branch-integrations/services/branch-integration-service";

import { runLeadIntake } from "../intake/lead-intake-service";
import { ProviderHttpError } from "./http-client";
import { clearIntegrationProblem, reportIntegrationProblem } from "./integration-health";
import {
  claimInboundEvent,
  completeInboundEvent,
  discardInboundEvent,
  failInboundEvent,
  findDueInboundEventIds,
} from "./inbound-event-store";
import { isProduction } from "./integration-env";
import { getInboundEventHandler } from "./registry";
import { PermanentIntegrationError, type ResolvedEndpoint } from "./types";

/**
 * Processes one stored event: claim -> handler -> integration/branch -> normalize -> intake.
 * Safe to call more than once for the same id (only one caller wins the claim).
 * Never throws: failures are recorded on the event and retried with backoff.
 */
export async function processInboundEvent(id: string): Promise<void> {
  const event = await claimInboundEvent(id);
  if (!event) return;

  let endpointId: string | null = null;

  try {
    if (event.source === "DEV_TEST" && isProduction()) {
      await completeInboundEvent(id, { status: "IGNORED", note: "Test events are ignored in production." });
      return;
    }

    const handler = getInboundEventHandler(event.source, event.eventType);
    if (!handler) {
      await completeInboundEvent(id, { status: "IGNORED", note: `No handler for ${event.eventType}.` });
      return;
    }

    const key = handler.route(event);
    if (!key) throw new PermanentIntegrationError("Event does not name an integration.");

    const endpoint = await prisma.branchIntegrationEndpoint.findUnique({
      where: { provider_providerEndpointId: key },
      select: {
        id: true,
        provider: true,
        providerEndpointId: true,
        providerAccountId: true,
        branchId: true,
        isActive: true,
        branch: { select: { isActive: true } },
      },
    });

    // Unknown or switched-off integration: keep the event so an admin can reprocess it later.
    if (!endpoint || !endpoint.isActive) {
      await completeInboundEvent(id, {
        status: "UNROUTED",
        provider: key.provider,
        endpointId: endpoint?.id ?? null,
        branchId: endpoint?.branchId ?? null,
        note: endpoint ? "Integration is disabled." : "No integration matches this event.",
      });
      return;
    }

    endpointId = endpoint.id;
    await prisma.branchIntegrationEndpoint.update({ where: { id: endpoint.id }, data: { lastEventAt: new Date() } });

    // Inactive branch is read-only: keep the event, create nothing.
    if (!endpoint.branch.isActive) {
      await completeInboundEvent(id, {
        status: "BRANCH_INACTIVE",
        provider: endpoint.provider,
        endpointId: endpoint.id,
        branchId: endpoint.branchId,
      });
      return;
    }

    const resolved: ResolvedEndpoint = {
      id: endpoint.id,
      provider: endpoint.provider,
      providerEndpointId: endpoint.providerEndpointId,
      providerAccountId: endpoint.providerAccountId,
      branchId: endpoint.branchId,
    };

    const normalized = await handler.normalize(event, {
      endpoint: resolved,
      getCredentials: async () => (await getDecryptedIntegrationCredentials(endpoint.id)).credentials,
    });

    const routing = { provider: endpoint.provider, endpointId: endpoint.id, branchId: endpoint.branchId };

    if (normalized.action === "ignore") {
      if (handler.discardWhenIgnored) await discardInboundEvent(id);
      else await completeInboundEvent(id, { ...routing, status: "IGNORED", note: normalized.reason });
      return;
    }

    if (normalized.action === "handled") {
      if (handler.discardWhenHandled) await discardInboundEvent(id);
      else await completeInboundEvent(id, { ...routing, status: "IGNORED", note: normalized.note ?? "Handled." });
      return;
    }

    const result = await runLeadIntake(normalized.input, resolved);

    if (result.outcome === "IGNORED" && handler.discardWhenIgnored) {
      await discardInboundEvent(id);
      return;
    }

    await completeInboundEvent(id, {
      ...routing,
      status: result.outcome === "LEAD_CREATED" ? "PROCESSED" : result.outcome === "KNOWN_CONTACT" ? "KNOWN_CONTACT" : "IGNORED",
      leadId: result.leadId,
      messageId: result.messageId,
      note: result.outcome === "IGNORED" ? "Known number; nothing to record." : null,
    });

    // A successful event clears a previous provider error (and the admins' notification).
    await clearIntegrationProblem(endpoint.id);
  } catch (error) {
    const permanent = error instanceof PermanentIntegrationError || error instanceof ZodError;
    const message = describeError(error);

    // Safe to log: id + our own message, no payload, phone or secret.
    console.error(`[integrations] event ${id} (${event.source}:${event.eventType}) attempt ${event.attempts} failed: ${message}`);

    await failInboundEvent(id, event.attempts, message, permanent).catch((storeError) =>
      console.error(`[integrations] could not record failure for event ${id}:`, storeError),
    );

    // Provider API problems (expired token, Sukam down): integrations page + admin notification.
    if (endpointId && error instanceof ProviderHttpError) {
      await reportIntegrationProblem(endpointId, message).catch(() => undefined);
    }
  }
}

/** Processes events one after another (keeps database load and lock waits predictable). */
export async function processInboundEvents(ids: string[]): Promise<void> {
  for (const id of ids) await processInboundEvent(id);
}

/** Job tick: everything new, due for retry, or whose worker died mid-way. */
export async function processDueInboundEvents(limit = 25): Promise<number> {
  const ids = await findDueInboundEventIds(limit);
  await processInboundEvents(ids);
  return ids.length;
}

function describeError(error: unknown): string {
  if (error instanceof ZodError) return "Event payload has an unexpected shape.";
  if (error instanceof Error) return error.message;
  return "Unknown error.";
}
