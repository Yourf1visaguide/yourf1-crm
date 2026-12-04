import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { ApiError } from "@/lib/api-error";
import { requireBranchPermission } from "@/lib/auth/require-branch-permission";
import { assertCanAccessBranch } from "@/lib/auth/branch-access";
import { createLeadSchema } from "@/features/clients/schemas/leads-schema";
import { createLead } from "@/features/clients/services/lead-service";

export async function POST(request: NextRequest) {
  try {
    // Refuses writes when the selected branch is inactive (read-only).
    const { actor } = await requireBranchPermission("LEAD_CREATE", request);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return handleApiError(new ApiError("INVALID_JSON", "Invalid JSON body.", 400));
    }

    const data = createLeadSchema.parse(body);

    // The lead's branch must be one this person works in (Admin: any branch), whatever branch is
    // selected in the header. createLead() then refuses an inactive branch.
    assertCanAccessBranch(actor, data.branchId);

    const lead = await createLead(data, actor);

    return successResponse(lead, {
      status: 201,
      message: "Lead created successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
