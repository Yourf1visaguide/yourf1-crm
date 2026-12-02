import "server-only";

import { z } from "zod";

import { normalizePhone } from "@/lib/phone/normalize-phone";

import type { InboundEventHandler } from "../../core/types";
import { callOutcome, fetchSukamCall, sukamCallSchema, sukamGuidSchema, sukamUidSchema } from "./sukam-client";

/**
 * What we store per Sukam call (InboundEvent.payload).
 * From the webhook: only app + uid (the webhook is unauthenticated, so nothing else is trusted).
 * From the poller: the call as returned by Sukam's authenticated API.
 */
export const storedSukamEventSchema = z.object({
  app: sukamGuidSchema,
  uid: sukamUidSchema,
  origin: z.enum(["hook", "poll"]),
  call: sukamCallSchema.optional(),
});

export type StoredSukamEvent = z.infer<typeof storedSukamEventSchema>;

/** Thrown while the call is still in progress: temporary, retried with backoff. */
class CallNotFinishedError extends Error {}

/**
 * Sukam IVR call ended (agreed rules):
 *   new number   -> Client + Lead (source IVR), auto-assigned
 *   known number -> skipped completely; the event row is deleted (no call log)
 * No conversation entries for IVR.
 */
export const sukamCallHandler: InboundEventHandler = {
  discardWhenIgnored: true,

  route(event) {
    const parsed = storedSukamEventSchema.safeParse(event.payload);
    return parsed.success ? { provider: "SUKAM_IVR", providerEndpointId: parsed.data.app } : null;
  },

  async normalize(event, { getCredentials }) {
    const stored = storedSukamEventSchema.parse(event.payload);

    // Verify-by-fetch: a forged webhook cannot create a lead because Sukam will not confirm the call.
    let call = stored.call ?? null;
    if (!call) {
      const { apiKey } = await getCredentials();
      if (!apiKey) throw new Error("Sukam API key is not configured.");
      call = await fetchSukamCall(stored.app, stored.uid, apiKey);
      // Unknown to Sukam: either forged or not available yet. Retried a few times, then FAILED.
      if (!call) throw new Error("Sukam did not confirm this call (yet).");
    }

    if (call.active) throw new CallNotFinishedError("Call is still in progress.");

    // Hidden or malformed caller id: nothing we can contact.
    if (!call.cli || !normalizePhone(call.cli)) {
      return { action: "ignore", reason: "Caller number is hidden or invalid." };
    }

    return {
      action: "intake",
      input: {
        provider: "SUKAM_IVR",
        leadSource: "IVR",
        rawPhone: call.cli,
        contactName: null,
        // Kept on the lead: lets us fetch the recording later (audio/AI), plus answered/missed.
        sourceRef: {
          subjectId: call.uid,
          details: {
            callStatus: callOutcome(call),
            durationSec: call.duration !== undefined ? Number(call.duration) || 0 : null,
            calledAt: call.time ?? null,
          },
        },
        conversationEntry: null,
      },
    };
  },
};
