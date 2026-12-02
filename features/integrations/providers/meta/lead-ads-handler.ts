import "server-only";

import { isProduction } from "../../core/integration-env";
import { PermanentIntegrationError, type InboundEventHandler } from "../../core/types";
import { fetchMetaLead, type MetaLead } from "./graph-client";
import { storedLeadgenEventSchema } from "./meta-webhook-schema";

// Dev only: a form whose token is exactly this gets a fake lead instead of a Graph API call.
const DEV_TEST_TOKEN = "DEV_TEST_TOKEN";

const PHONE_FIELDS = ["phone_number", "phone", "mobile", "mobile_number", "whatsapp_number", "contact_number"];

/**
 * Facebook / Instagram Lead Ads form submission.
 * The webhook only has ids; answers are fetched with the form's encrypted Page access token.
 * Routed by Form ID, so different forms of one Page can feed different branches.
 */
export const leadAdsHandler: InboundEventHandler = {
  route(event) {
    const parsed = storedLeadgenEventSchema.safeParse(event.payload);
    return parsed.success ? { provider: "META_LEAD_ADS", providerEndpointId: parsed.data.formId } : null;
  },

  async normalize(event, { endpoint, getCredentials }) {
    const stored = storedLeadgenEventSchema.parse(event.payload);

    // The form must belong to the Page configured on the integration.
    if (endpoint.providerAccountId && endpoint.providerAccountId !== stored.pageId) {
      throw new PermanentIntegrationError("Lead belongs to a different Facebook Page than the integration.");
    }

    const { pageAccessToken } = await getCredentials();
    if (!pageAccessToken) throw new PermanentIntegrationError("Page access token is not configured.");

    const lead =
      !isProduction() && pageAccessToken === DEV_TEST_TOKEN
        ? devFakeLead(stored.leadgenId, stored.formId)
        : await fetchMetaLead(stored.leadgenId, pageAccessToken);

    const answers = Object.fromEntries(lead.field_data.map((field) => [field.name, field.values.join(", ")]));
    const phone = findPhone(answers);
    // Agreed rule: the form must ask for a phone; without one we cannot contact the person.
    if (!phone) throw new PermanentIntegrationError("Form submission has no phone number. Make the phone question required in the form.");

    const instagram = lead.platform === "ig";
    const attribution = {
      formId: stored.formId,
      pageId: stored.pageId,
      adId: lead.ad_id ?? stored.adId,
      campaignId: lead.campaign_id ?? null,
      platform: lead.platform ?? null,
      isOrganic: lead.is_organic ?? null,
    };

    return {
      action: "intake",
      input: {
        provider: "META_LEAD_ADS",
        leadSource: instagram ? "INSTAGRAM" : "FACEBOOK",
        rawPhone: phone,
        contactName: findName(answers),
        contactEmail: answers.email?.trim() || null,
        sourceRef: { subjectId: stored.leadgenId, details: attribution },
        conversationEntry: {
          channel: instagram ? "INSTAGRAM_LEAD" : "FACEBOOK_LEAD",
          externalMessageId: stored.leadgenId,
          type: "FORM_SUBMISSION",
          body: null,
          details: { ...attribution, answers },
          messageAt: parseTime(lead.created_time, stored.createdTime),
        },
      },
    };
  },
};

function findPhone(answers: Record<string, string>): string | null {
  for (const key of PHONE_FIELDS) {
    if (answers[key]?.trim()) return answers[key].trim();
  }
  // Custom questions, e.g. "your_whatsapp_number".
  const custom = Object.entries(answers).find(([key, value]) => /phone|mobile|whatsapp/i.test(key) && value.trim());
  return custom ? custom[1].trim() : null;
}

function findName(answers: Record<string, string>): string | null {
  const full = answers.full_name?.trim() || answers.name?.trim();
  if (full) return full;
  const parts = [answers.first_name, answers.last_name].map((value) => value?.trim()).filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : null;
}

function parseTime(graphTime: string | undefined, webhookUnixSeconds: number | null): Date {
  const fromGraph = graphTime ? new Date(graphTime) : null;
  if (fromGraph && !Number.isNaN(fromGraph.getTime())) return fromGraph;
  return webhookUnixSeconds ? new Date(webhookUnixSeconds * 1000) : new Date();
}

/** DEV ONLY: deterministic fake submission (phone derived from the leadgen id). */
function devFakeLead(leadgenId: string, formId: string): MetaLead {
  return {
    id: leadgenId,
    form_id: formId,
    platform: "fb",
    created_time: new Date().toISOString(),
    field_data: [
      { name: "full_name", values: ["Test Form Lead"] },
      { name: "phone_number", values: [`+9198${leadgenId.slice(-8).padStart(8, "0")}`] },
      { name: "email", values: ["test.lead@example.com"] },
      { name: "which_country_do_you_want_to_study_in?", values: ["Canada"] },
    ],
  };
}
