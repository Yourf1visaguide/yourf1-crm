import { Badge } from "@/components/ui/badge";

type BadgeVariant = "success" | "info" | "warning" | "danger" | "secondary" | "neutral";

/**
 * Where a lead came from, as a coloured badge (same look everywhere). A new source = one line here;
 * anything unknown shows as a neutral badge with a readable name.
 */
const SOURCES: Record<string, { label: string; variant: BadgeVariant }> = {
  WHATSAPP: { label: "WhatsApp", variant: "success" }, // green
  IVR: { label: "IVR", variant: "info" }, // blue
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
  return SOURCES[source]?.label ?? readable(source);
}

export function LeadSourceBadge({ source }: { source: string }) {
  const config = SOURCES[source];
  return (
    <Badge variant={config?.variant ?? "neutral"} className="whitespace-nowrap">
      {config?.label ?? readable(source)}
    </Badge>
  );
}
