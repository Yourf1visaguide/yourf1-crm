import { Badge } from "@/components/ui/badge";

import { leadSourceLabel, leadSourceVariant } from "../lead-sources";

export { leadSourceLabel } from "../lead-sources";

/** Where a lead came from, as a coloured badge (names and colours: features/clients/lead-sources.ts). */
export function LeadSourceBadge({ source }: { source: string }) {
  return (
    <Badge variant={leadSourceVariant(source)} className="whitespace-nowrap">
      {leadSourceLabel(source)}
    </Badge>
  );
}
