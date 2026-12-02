import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";

import { ApiError } from "@/lib/api-error";
import { requirePermission } from "@/lib/auth/require-permission";
import { resolveRequestBranchContext } from "@/lib/auth/resolve-branch-context";
import { assertCanAccessBranch } from "@/lib/auth/branch-access";

import { employeeFormSchema } from "@/features/users/schemas/user-schema";
import { createEmployee } from "@/features/users/services/employee-service";
import { getEmployees } from "@/features/users/queries/employee-queries";
import { employeeListQuerySchema } from "@/features/users/schemas/employee-list-schema";
import { ROLE_PERMISSIONS } from "@/lib/auth/role-permission-mapping";

export async function POST(request: NextRequest) {
  try {
    const actor = await requirePermission("EMPLOYEE_CREATE");

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return handleApiError(
        new ApiError("INVALID_JSON", "Invalid JSON body.", 400),
      );
    }

    const data = employeeFormSchema.parse(body);

    // Staff can only be created in a branch the actor can access.
    assertCanAccessBranch(actor, data.branchId);

    if (data.additionalBranchIds.length > 0) {
      await requirePermission("BRANCH_ACCESS_MANAGE");
    }

    const employee = await createEmployee(data, actor);

    return successResponse(employee, {
      status: 201,
      message: "Employee created successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("EMPLOYEE_READ");

    const searchParams = request.nextUrl.searchParams;

    const query = employeeListQuerySchema.parse({
      from: searchParams.get("from") ?? undefined,
      to: searchParams.get("to") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
      search: searchParams.get("search") ?? undefined,
      sortBy: searchParams.get("sortBy") ?? undefined,
      sortOrder: searchParams.get("sortOrder") ?? undefined,
    });

    // Validates the x-branch-id header against the actor's branch access.
    const branchContext = await resolveRequestBranchContext(request, actor);

    const result = await getEmployees(query, actor, branchContext.branchId);

    return successResponse(result, {
      message: "Employees fetched successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
