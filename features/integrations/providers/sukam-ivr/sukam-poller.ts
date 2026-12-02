import "server-only";

import { prisma } from "@/lib/prisma";
import { getDecryptedIntegrationCredentials } from "@/features/branch-integrations/services/branch-integration-service";

import { ProviderHttpError } from "../../core/http-client";
import { clearIntegrationProblem, reportIntegrationProblem } from "../../core/integration-health";
import { saveInboundEvents } from "../../core/inbound-event-store";
import type { InboundEventDraft } from "../../core/types";
import { callTime, listSukamCalls, toIstDate, type SukamCall } from "./sukam-client";
import type { StoredSukamEvent } from "./sukam-handler";

// First poll of a new integration: do not import old history.
const FIRST_POLL_LOOKBACK_MS = 24 * 60 * 60 * 1000;
const MAX_PAGES_PER_POLL = 5;

/**
 * Catches calls whose webhook never arrived. Uses the same dedupe key as the webhook
 * ("call:<uid>"), so a call seen by both is processed once.
 * Returns the ids of newly stored events (processed by the caller).
 */
export async function pollSukamCalls(): Promise<string[]> {
  const endpoints = await prisma.branchIntegrationEndpoint.findMany({
    where: { provider: "SUKAM_IVR", isActive: true, branch: { isActive: true } },
    select: { id: true, providerEndpointId: true, lastSyncAt: true, createdAt: true },
  });

  const newIds: string[] = [];

  for (const endpoint of endpoints) {
    // Taken BEFORE listing, so a call starting during this poll is included next time.
    const pollStartedAt = new Date();
    // No overlap needed: the cursor never moves past a call that was still in progress.
    // (An overlap would re-process known numbers, whose events are deleted, on every poll.)
    const since = endpoint.lastSyncAt ?? new Date(Math.max(endpoint.createdAt.getTime(), Date.now() - FIRST_POLL_LOOKBACK_MS));

    try {
      const { credentials } = await getDecryptedIntegrationCredentials(endpoint.id);
      if (!credentials.apiKey) continue;

      const calls: SukamCall[] = [];
      for (let page = 1; page <= MAX_PAGES_PER_POLL; page += 1) {
        // Sukam filters by DATE only, so the same day's calls come back on every poll...
        const result = await listSukamCalls(endpoint.providerEndpointId, credentials.apiKey, toIstDate(since), page);
        calls.push(...result.calls);
        if (page >= result.totalPages) break;
      }

      // ...and we keep only finished calls after our cursor. A call without a time cannot be
      // placed, so it is left to the webhook (otherwise it would be re-read on every poll).
      const finished = calls.filter((call) => {
        const time = callTime(call);
        return !call.active && time !== null && time.getTime() >= since.getTime();
      });
      const drafts: InboundEventDraft[] = finished.map((call) => {
        const payload: StoredSukamEvent = { app: endpoint.providerEndpointId, uid: call.uid, origin: "poll", call };
        return { source: "SUKAM", dedupeKey: `call:${call.uid}`, subjectId: call.uid, eventType: "call.ended", payload };
      });

      newIds.push(...(await saveInboundEvents(drafts)));

      // Do not move the cursor past a call still in progress; it is picked up on a later poll.
      const activeTimes = calls
        .filter((call) => call.active)
        .map((call) => callTime(call)?.getTime())
        .filter((time): time is number => time !== undefined);
      const cursor = activeTimes.length > 0 ? new Date(Math.min(pollStartedAt.getTime(), ...activeTimes)) : pollStartedAt;

      await prisma.branchIntegrationEndpoint.update({
        where: { id: endpoint.id },
        data: { lastSyncAt: cursor },
      });
      await clearIntegrationProblem(endpoint.id);
    } catch (error) {
      const message = error instanceof ProviderHttpError ? error.message : "Sukam poll failed.";
      console.error(`[integrations] sukam poll for endpoint ${endpoint.id} failed: ${error instanceof Error ? error.message : error}`);
      await reportIntegrationProblem(endpoint.id, message).catch(() => undefined);
    }
  }

  return newIds;
}
