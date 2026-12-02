import "server-only";

import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { InboundEventSource, InboundEventStatus } from "@/prisma/generated/prisma/enums";

import type { InboundEventListResponse } from "./types";

export const inboundEventListQuerySchema = z.object({
  status: z.enum(InboundEventStatus).optional(),
  source: z.enum(InboundEventSource).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(10).max(100).default(25),
});

export type InboundEventListQuery = z.infer<typeof inboundEventListQuerySchema>;

/**
 * Admin log of provider events. Returns a summary only: never the raw payload
 * (it can hold phone numbers / names) and never credentials.
 */
export async function listInboundEvents(query: InboundEventListQuery): Promise<InboundEventListResponse> {
  const where = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.source ? { source: query.source } : {}),
  };

  const [rows, total, statusGroups] = await Promise.all([
    prisma.inboundEvent.findMany({
      where,
      orderBy: { receivedAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: {
        id: true,
        source: true,
        eventType: true,
        subjectId: true,
        status: true,
        provider: true,
        attempts: true,
        lastError: true,
        receivedAt: true,
        processedAt: true,
        payloadPurgedAt: true,
        branch: { select: { name: true } },
        endpoint: { select: { displayName: true } },
        lead: { select: { id: true, leadCode: true } },
      },
    }),
    prisma.inboundEvent.count({ where }),
    prisma.inboundEvent.groupBy({ by: ["status"], _count: { _all: true }, orderBy: { status: "asc" } }),
  ]);

  const counts = Object.fromEntries(Object.values(InboundEventStatus).map((status) => [status, 0])) as Record<InboundEventStatus, number>;
  for (const group of statusGroups) {
    const count = group._count;
    if (count && typeof count === "object" && "_all" in count) counts[group.status] = count._all ?? 0;
  }

  return {
    events: rows.map((row) => ({
      id: row.id,
      source: row.source,
      eventType: row.eventType,
      subjectId: row.subjectId,
      status: row.status,
      provider: row.provider,
      attempts: row.attempts,
      lastError: row.lastError,
      branchName: row.branch?.name ?? null,
      endpointName: row.endpoint?.displayName ?? null,
      lead: row.lead,
      receivedAt: row.receivedAt.toISOString(),
      processedAt: row.processedAt?.toISOString() ?? null,
      // Reprocess needs the payload, which is purged after 90 days.
      canReprocess: (row.status === "FAILED" || row.status === "UNROUTED") && !row.payloadPurgedAt,
    })),
    counts,
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
  };
}
