import { canUseAccount } from "@/lib/auth/account-status";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  handleApiError,
  successResponse,
} from "@/lib/api-response";
import { ApiError } from "@/lib/api-error";

export async function GET() {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    });
    if (!session) {
      throw new ApiError(
        "UNAUTHENTICATED",
        "Authentication required",
        401,
      );
    }

    const user = await prisma.user.findUnique({
      where: {
        id: session.user.id,
      },
      select: {
        id: true,
        name: true,
        email: true,
        username: true,
        isActive: true,
        roles: true,
        branchId: true,
        branch: { select: { isActive: true } },
        branchAccesses: { select: { branchId: true } },

        employee: {
          select: {
            id: true,
            employeeCode: true,
            department: true,
            designation: true,
            employmentStatus: true,
          },
        },
      },
    });
    if (!user) {
      throw new ApiError(
        "UNAUTHENTICATED",
        "User account no longer exists.",
        401,
      );
    }

    if (!canUseAccount(user)) {
      throw new ApiError(
        "UNAUTHENTICATED",
        "Your account has been disabled.",
        401,
      );
    }

    const { branch, ...currentUser } = user;

    // Same lockout as requirePermission: non-admins with an inactive primary branch.
    if (branch && !branch.isActive && !user.roles.includes("ADMIN")) {
      throw new ApiError(
        "BRANCH_INACTIVE",
        "Your branch has been deactivated. Please contact an administrator.",
        403,
      );
    }

    return successResponse(currentUser, {
      message: "User fetched successfully",
    });
  } catch (error) {
    return handleApiError(error);
  }
}