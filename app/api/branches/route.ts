import { NextRequest } from "next/server";
import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { prisma } from "@/lib/prisma";
import { branchFormSchema, branchSettingsSourceSchema } from "@/features/branches/schemas/branch-schema";
import { createBranch } from "@/features/branches/services/branch-service";

// Branch options for dropdowns (e.g. ?active=true in the employee form).
export async function GET(request: NextRequest) {
  try {
    await requirePermission("BRANCH_READ");
    const activeOnly = request.nextUrl.searchParams.get("active") === "true";

    const branches = await prisma.branch.findMany({
      where: activeOnly ? { isActive: true } : undefined,
      select: {
        id: true,
        branchCode: true,
        name: true,
        city: true,
        state: true,
        isActive: true,
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });

    return successResponse(branches, { message: "Branches fetched successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST /api/branches - create a branch (admins). */
export async function POST(request: NextRequest) {
  try {
    const actor = await requirePermission("BRANCH_CREATE");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError("INVALID_JSON", "Invalid JSON body.", 400);
    }

    // "settingsFrom" (company defaults, or copy another branch's own settings) sits next to the
    // branch fields, which are validated by the shared, strict branch form schema.
    const { settingsFrom, ...fields } = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
    const data = branchFormSchema.parse(fields);
    const branch = await createBranch(data, actor, branchSettingsSourceSchema.parse(settingsFrom ?? null));

    return successResponse(branch, { status: 201, message: "Branch created successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}
