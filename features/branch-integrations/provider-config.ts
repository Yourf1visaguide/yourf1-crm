import type { IntegrationProvider } from "@/prisma/generated/prisma/enums";

/**
 * One entry per provider: labels for the form AND the rules the server enforces.
 * Shared by client and server (contains no secrets). New provider = one entry here.
 */
export type ProviderConfig = {
  label: string;
  namePlaceholder: string;
  // null = this provider has no business phone number (Lead Ads use the Form ID).
  phone: { label: string } | null;
  endpointId: { label: string; placeholder: string; help: string };
  accountId: { label: string; placeholder: string; required: boolean };
  // The single credential each provider needs, and its key inside the encrypted JSON.
  credential: { key: string; label: string; placeholder: string };
};

export const INTEGRATION_PROVIDERS = ["META_WHATSAPP", "META_LEAD_ADS", "SUKAM_IVR"] as const satisfies readonly IntegrationProvider[];

export const PROVIDER_CONFIG: Record<IntegrationProvider, ProviderConfig> = {
  META_WHATSAPP: {
    label: "Meta WhatsApp Cloud API",
    namePlaceholder: "Main office WhatsApp",
    phone: { label: "WhatsApp business number" },
    endpointId: {
      label: "Meta Phone Number ID",
      placeholder: "Enter the Meta Phone Number ID",
      help: "WhatsApp Manager → API setup. Incoming messages are matched to this branch by this ID.",
    },
    accountId: { label: "WhatsApp Business Account ID", placeholder: "Enter the WABA ID", required: true },
    credential: { key: "accessToken", label: "Meta permanent access token", placeholder: "Enter your Meta access token" },
  },
  META_LEAD_ADS: {
    label: "Facebook / Instagram Lead Ads",
    namePlaceholder: "Canada study ad form",
    phone: null,
    endpointId: {
      label: "Lead form ID",
      placeholder: "Enter the lead form ID",
      help: "Meta Business Suite → Instant forms. Leads from this form go to this branch. Make the phone question required in the form.",
    },
    accountId: { label: "Facebook Page ID", placeholder: "Enter the Page ID", required: true },
    credential: { key: "pageAccessToken", label: "Page access token", placeholder: "Enter the Page access token" },
  },
  SUKAM_IVR: {
    label: "Sukam IVR",
    namePlaceholder: "Main office IVR",
    phone: { label: "IVR phone number (the number customers dial)" },
    endpointId: {
      label: "Sukam App GUID",
      placeholder: "e.g. 1ad71f27-1c8c-43be-855c-7e73af54ee07",
      help: "The app's long ID (UUID), shown as \"aguid\" in Sukam call logs. Not the short number from the app list. Calls to this IVR create leads in this branch.",
    },
    accountId: { label: "Provider account ID (optional)", placeholder: "Optional", required: false },
    credential: { key: "apiKey", label: "Sukam API key", placeholder: "Enter your Sukam API key" },
  },
};

export function providerLabel(provider: IntegrationProvider): string {
  return PROVIDER_CONFIG[provider]?.label ?? provider;
}
