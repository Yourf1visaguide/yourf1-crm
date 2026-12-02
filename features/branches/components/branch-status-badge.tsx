import { CheckCircle2, Lock } from "lucide-react";

import { Badge } from "@/components/ui/badge";

export default function BranchStatusBadge({ isActive }: { isActive: boolean }) {
  return isActive ? (
    <Badge variant="success">
      <CheckCircle2 />
      Active
    </Badge>
  ) : (
    <Badge variant="warning">
      <Lock />
      Inactive
    </Badge>
  );
}
