import { requireBrowserOrigin } from "@/lib/http/browser-origin";
import { after } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/audit";
import { requeueInboundEvent } from "@/features/integrations/core/inbound-event-store";
import { processInboundEvent } from "@/features/integrations/core/processor";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/integrations/events/:id/reprocess
 * Puts a FAILED or UNROUTED event back in the queue (e.g. after fixing a token or adding the
 * missing integration) and processes it right after the response. Admin-only.
 */
export async function POST(_request: Request, { params }: RouteContext) {
  try {
    requireBrowserOrigin(_request);
    const actor = await requirePermission("BRANCH_UPDATE");
    const { id } = await params;

    // Requeue + audit in one transaction (no audit without the change, and the other way round).
    await prisma.$transaction(async (tx) => {
      const queued = await requeueInboundEvent(id, tx);
      if (!queued) {
        throw new ApiError("CONFLICT", "Only failed or unrouted events that still have their data can be reprocessed.", 409);
      }
      await writeAudit(tx, { actorId: actor.id, action: "INBOUND_EVENT_REPROCESSED", entityType: "InboundEvent", entityId: id });
    });

    after(() => processInboundEvent(id));

    return successResponse({ id }, { message: "Event queued for reprocessing." });
  } catch (error) {
    return handleApiError(error);
  }
}
