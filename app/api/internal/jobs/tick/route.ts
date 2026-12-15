import { logError } from "@/lib/log-error";
import { purgeOldInboundPayloads } from "@/features/integrations/core/inbound-event-store";
import { getIntegrationSecret } from "@/features/integrations/core/integration-env";
import { processDueInboundEvents } from "@/features/integrations/core/processor";
import { rateLimit } from "@/features/integrations/core/rate-limit";
import { pollSukamCalls } from "@/features/integrations/providers/sukam-ivr/sukam-poller";
import { mirrorPendingInboundMedia } from "@/features/messaging/inbound-media";
import { runCallTaskJobs } from "@/features/lead-work/server/call-task-jobs";
import { sendFollowUpReminders } from "@/features/client-profile/server/follow-up-reminders";
import { sendDocumentReminders } from "@/features/documents/server/document-reminders";
import { tidyNotifications } from "@/features/notifications/server/notification-service";
import { runInboxSlaJobs } from "@/features/conversations/server/inbox-sla";
import { clientIp, safeEqual, webhookResponse } from "@/features/integrations/core/webhook-security";

/**
 * Background job tick. Call every 1-5 minutes from any scheduler (Vercel Cron, system cron,
 * GitHub Actions...) with header:  Authorization: Bearer <CRON_SECRET>
 *
 * Runs: Sukam poller, inbound event retries (and anything after() missed), payload purge.
 * Also: notification housekeeping, call tasks (due calls, missed visits, escalation). Later: SLA checks.
 */
async function handle(request: Request) {
  const secret = getIntegrationSecret("CRON_SECRET");
  if (!secret) return webhookResponse(503);

  if (!rateLimit(`jobs-tick:${clientIp(request)}`, 30, 60_000)) return webhookResponse(429);

  const header = request.headers.get("authorization") ?? "";
  if (!safeEqual(header, `Bearer ${secret}`)) return webhookResponse(401);

  try {
    // Calls whose Sukam webhook never arrived (same dedupe key, so no doubles).
    const polledCalls = (await pollSukamCalls()).length;
    const processed = await processDueInboundEvents(25);
    // Keep WhatsApp media before Meta deletes it (~30 days).
    const mediaCopied = await mirrorPendingInboundMedia(10);
    const purged = await purgeOldInboundPayloads();
    // Read notifications auto-archive after 30 days; archived ones are deleted after 90.
    const notifications = await tidyNotifications();
    // Telecaller call tasks: missed visits, due calls, escalation to Reception/Admin.
    const callTasks = await runCallTaskJobs();
    // Profile follow-ups due within the hour / overdue (each reminder sent once).
    const followUpReminders = await sendFollowUpReminders();
    // Missing documents of converted clients (every N days, office hours) + missing checklists.
    const documents = await sendDocumentReminders();
    // Student WhatsApp messages past the reply time (24 h, Sundays skipped): alert Admin once.
    const inboxSla = await runInboxSlaJobs();

    return Response.json(
      { ok: true, polledCalls, processed, mediaCopied, purged, notifications, callTasks, followUpReminders, documents, inboxSla },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    logError("jobs.tick", error);
    return webhookResponse(500);
  }
}

export const GET = handle;
export const POST = handle;
