import { Prisma } from "@/prisma/generated/prisma/client";
import { readJson } from "@/lib/http/read-body";
import { NextRequest } from "next/server";

import { z } from "zod";

import {
  handleApiError,
  successResponse,
} from "@/lib/api-response";

import { ApiError } from "@/lib/api-error";
import { requirePermission } from "@/lib/auth/require-permission";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/audit";
import { refreshChatAccess } from "@/features/chat/server/refresh-access";
import { isAdmin } from "@/lib/auth/admin-guard";
import { assertEmployeesInActorBranches } from "@/features/users/services/employee-access";

const deactivateUsersSchema = z.object({
  employeeIds: z
    .array(z.string().min(1))
    .min(1, "Select at least one employee.")
    .max(100, "You can deactivate up to 100 employees at once.")
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Duplicate employee IDs are not allowed.",
    ),
});

export async function POST(request: NextRequest) {
  try {
    const currentUser = await requirePermission(
      "EMPLOYEE_DEACTIVE",
    );

    const body = await readJson(request);

    const { employeeIds } =
      deactivateUsersSchema.parse(body);

    await assertEmployeesInActorBranches(currentUser, employeeIds, "write");

    const result = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Employee" WHERE id IN (${Prisma.join(employeeIds)}) ORDER BY id FOR UPDATE`;
        const employees =
          await tx.employee.findMany({
            where: {
              id: {
                in: employeeIds,
              },
            },
            select: {
              id: true,
              userId: true,
              employmentStatus: true,
              user: {
                select: {
                  roles: true,
                  isActive: true,
                },
              },
            },
          });

        if (employees.length !== employeeIds.length) {
          throw new ApiError(
            "NOT_FOUND",
            "One or more selected employees could not be found.",
            404,
          );
        }

        // Only an administrator can deactivate an administrator account.
        if (
          !isAdmin(currentUser.roles) &&
          employees.some((employee) => isAdmin(employee.user.roles))
        ) {
          throw new ApiError(
            "FORBIDDEN",
            "Only an administrator can deactivate an administrator account.",
            403,
          );
        }

        const userIds = employees.map(
          (employee) => employee.userId,
        );

        // Prevent an administrator from accidentally
        // removing their own access.
        if (userIds.includes(currentUser.id)) {
          throw new ApiError(
            "SELF_DEACTIVATION_NOT_ALLOWED",
            "You cannot deactivate your own account.",
            400,
          );
        }

        const activeEmployees = employees.filter(
          (employee) =>
            employee.employmentStatus === "ACTIVE" || employee.user.isActive,
        );

        if (activeEmployees.length === 0) {
          return {
            count: 0,
          };
        }

        const activeEmployeeIds =
          activeEmployees.map(
            (employee) => employee.id,
          );

        const activeUserIds =
          activeEmployees.map(
            (employee) => employee.userId,
          );

        await tx.employee.updateMany({
          where: {
            id: {
              in: activeEmployeeIds,
            },
            employmentStatus: "ACTIVE",
          },
          data: {
            employmentStatus: "INACTIVE",
          },
        });

        await tx.user.updateMany({
          where: {
            id: {
              in: activeUserIds,
            },
          },
          data: {
            isActive: false,
          },
        });

        // Revoke existing Better Auth sessions
        // immediately.
        await tx.session.deleteMany({
          where: {
            userId: {
              in: activeUserIds,
            },
          },
        });

        // Audit: one row per deactivated account (same transaction).
        for (const employee of activeEmployees) {
          await writeAudit(tx, {
            actorId: currentUser.id,
            action: "EMPLOYEE_DEACTIVATED",
            entityType: "User",
            entityId: employee.userId,
            metadata: { employeeId: employee.id, sessionsRevoked: true },
          });
        }

        return {
          count: activeEmployees.length,
          userIds: activeUserIds,
        };
      },
    );

    // Close their live chat connections now (after the commit).
    await Promise.all((result.userIds ?? []).map((userId) => refreshChatAccess(userId)));

    return successResponse({ count: result.count }, {
      message: `${result.count} employee${
        result.count === 1 ? "" : "s"
      } deactivated successfully.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}