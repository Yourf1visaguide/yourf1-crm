import { NextRequest } from "next/server";

import {
  handleApiError,
  successResponse,
} from "@/lib/api-response";

import { requirePermission } from "@/lib/auth/require-permission";
import { getAccessibleBranchIds } from "@/lib/auth/branch-access";
import { resolveRequestBranchContext } from "@/lib/auth/resolve-branch-context";
import { resolveDateRange } from "@/lib/date-range";

import {
  userDashboardQuerySchema,
} from "@/features/dashboard/schemas/user-dashboard-schema";

import {
  getUserDashboard,
} from "@/features/dashboard/queries/user-dashboard-queries";

// Office-day boundaries (IST), same as the lead queries.
function officeDateStart(value: string) {
  return new Date(`${value}T00:00:00.000+05:30`);
}

function officeDateEndExclusive(value: string) {
  const date = officeDateStart(value);
  date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("EMPLOYEE_READ");
    const branchContext = await resolveRequestBranchContext(request, actor);

    const query = userDashboardQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );

    // Missing dates fall back to the app's default office date range.
    const range = resolveDateRange({ from: query.from, to: query.to });

    const data = await getUserDashboard({
      from: officeDateStart(range.from),
      toExclusive: officeDateEndExclusive(range.to),
      branchId: branchContext.branchId,
      accessibleBranchIds: getAccessibleBranchIds(actor),
    });

    return successResponse(data, {
      message: "User dashboard data fetched successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
