/**
 * Lead sources: one name and one badge colour for every screen (tables, form, insights, profile).
 * Pure and client-safe. A new source = one line here (plus the LeadSource enum in the schema);
 * anything unknown shows as a neutral badge with a readable name.
 */

export type LeadSourceVariant = "success" | "info" | "warning" | "danger" | "secondary" | "neutral" | "default";

export const LEAD_SOURCES: Record<string, { label: string; variant: LeadSourceVariant }> = {
  WHATSAPP: { label: "WhatsApp", variant: "success" }, // green
  IVR: { label: "IVR", variant: "info" }, // blue
  CALL: { label: "Call", variant: "default" }, // client phoned the office directly
  INSTAGRAM: { label: "Instagram", variant: "danger" }, // rose
  FACEBOOK: { label: "Facebook", variant: "secondary" },
  WALK_IN: { label: "Walk-in", variant: "warning" }, // amber
  REFERRAL: { label: "Referral", variant: "neutral" },
  WEBSITE: { label: "Website", variant: "neutral" },
  PARTNER: { label: "Partner", variant: "neutral" },
  OTHER: { label: "Other", variant: "neutral" },
};

function readable(value: string) {
  const text = value.replaceAll("_", " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function leadSourceLabel(source: string) {
  return LEAD_SOURCES[source]?.label ?? readable(source);
}

export function leadSourceVariant(source: string): LeadSourceVariant {
  return LEAD_SOURCES[source]?.variant ?? "neutral";
}
