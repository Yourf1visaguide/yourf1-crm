import { logError } from "@/lib/log-error";
import { refreshChatAccess } from "@/features/chat/server/refresh-access";
import "server-only";

import { Prisma, ROLES } from "@/prisma/generated/prisma/client";

import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { auth } from "@/lib/auth";
import { assertActiveBranch, hasPermission } from "@/lib/auth/branch-access";
import {
  assertCanAssignRoles,
  assertCanManageAccount,
} from "@/lib/auth/admin-guard";

import type {
  CompensationInput,
  CreateEmployeeFormValues,
  WorkScheduleInput,
} from "@/features/users/schemas/user-schema";
import { hashPassword } from "better-auth/crypto";

import type { EditEmployeeFormValues } from "@/features/users/schemas/user-schema";
import { ROLE_PERMISSIONS } from "@/lib/auth/role-permission-mapping";
import { writeAudit } from "@/lib/audit/audit";
import { pickUsername } from "@/lib/auth/username";

function dateOnly(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

async function cleanupAuthUser(userId: string) {
  try {
    /*
     * Better Auth stores sessions/accounts against the User.
     * Your Prisma schema uses cascading relations, so deleting
     * the user also removes those dependent auth records.
     */
    await prisma.user.delete({
      where: {
        id: userId,
      },
    });
  } catch (error) {
    /*
     * This is important operationally:
     * if cleanup itself fails, we need a server-side log because
     * an orphaned authentication account may now exist.
     */
    logError("employee.cleanup", error);
  }
}

type CreateEmployeeActor = {
  id: string;
  roles: ROLES[];
};

export async function createEmployee(
  data: CreateEmployeeFormValues,
  actor: CreateEmployeeActor,
) {
  // Only an ADMIN can create another ADMIN. Checked before any account
  // is created so no auth user has to be cleaned up.
  assertCanAssignRoles(actor.roles, data.roles);

  const normalizedEmail = data.email.trim().toLowerCase();
  const normalizedEmployeeCode = data.employeeCode.trim().toUpperCase();
  const normalizedName = data.name.trim();

  /*
   * Preflight checks improve UX, but they are NOT sufficient for
   * concurrency. Database unique constraints remain authoritative.
   */
  const [existingUser, existingEmployee] = await prisma.$transaction([
    prisma.user.findUnique({
      where: {
        email: normalizedEmail,
      },
      select: {
        id: true,
        employee: {
          select: {
            id: true,
          },
        },
      },
    }),

    prisma.employee.findUnique({
      where: {
        employeeCode: normalizedEmployeeCode,
      },
      select: {
        id: true,
      },
    }),
  ]);

  if (existingUser?.employee) {
    throw new ApiError(
      "EMPLOYEE_EXISTS",
      "An employee with this email already exists.",
      409,
    );
  }

  if (existingUser && !existingUser.employee) {
    throw new ApiError(
      "EMAIL_ALREADY_EXISTS",
      "This email address is already associated with another account.",
      409,
    );
  }

  if (existingEmployee) {
    throw new ApiError(
      "EMPLOYEE_CODE_EXISTS",
      "An employee with this employee code already exists.",
      409,
    );
  }

  /*
   * Step 1:
   * Let Better Auth create the authentication identity and password.
   */
  let authUserId: string;

  try {
    // Username = part of the e-mail before "@" (unique; used for @mentions and on Activity).
    const username = await pickUsername(prisma, normalizedEmail);
    const result = await auth.api.signUpEmail({
      body: {
        name: normalizedName,
        email: normalizedEmail,
        password: data.password,
        username,
      },
    });

    if (!result.user) {
      throw new ApiError(
        "AUTH_USER_CREATE_FAILED",
        "Unable to create the employee account.",
        400,
      );
    }

    authUserId = result.user.id;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    logError("employee.signup", error);

    throw new ApiError(
      "AUTH_USER_CREATE_FAILED",
      "Unable to create the employee account.",
      400,
    );
  }

  /*
   * Step 2:
   * CRM creation is ONE transaction.
   *
   * If employee, compensation, schedule, or role assignment fails,
   * everything in this transaction rolls back.
   */
  try {
    const employee = await prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findFirst({
        where: {
          id: data.branchId,
          isActive: true,
        },
        select: {
          id: true,
        },
      });

      if (!branch) {
        throw new ApiError(
          "BAD_REQUEST",
          "Selected branch does not exist or is inactive.",
          400,
        );
      }

      const additionalBranchIds = [...new Set(data.additionalBranchIds ?? [])];

      if (additionalBranchIds.includes(data.branchId)) {
        throw new ApiError(
          "BAD_REQUEST",
          "Primary branch cannot also be an additional branch.",
          400,
        );
      }

      if (additionalBranchIds.length > 0) {
        const activeBranches = await tx.branch.findMany({
          where: {
            id: {
              in: additionalBranchIds,
            },
            isActive: true,
          },
          select: {
            id: true,
          },
        });

        if (activeBranches.length !== additionalBranchIds.length) {
          throw new ApiError(
            "BAD_REQUEST",
            "One or more additional branches do not exist or are inactive.",
            400,
          );
        }
      }
      await tx.user.update({
        where: {
          id: authUserId,
        },
        data: {
          roles: {
            set: data.roles,
          },
          isActive: data.employmentStatus === "ACTIVE",
          branchId: data.branchId,
        },
      });

      if (additionalBranchIds.length > 0) {
        await tx.userBranchAccess.createMany({
          data: additionalBranchIds.map((branchId) => ({
            userId: authUserId,
            branchId,
          })),
        });
      }

      const created = await tx.employee.create({
        data: {
          employeeCode: normalizedEmployeeCode,
          department: data.department,
          designation: data.designation?.trim() || null,
          joiningDate: dateOnly(data.joiningDate),
          employmentStatus: data.employmentStatus,

          user: {
            connect: {
              id: authUserId,
            },
          },

          compensation: {
            create: {
              monthlySalary: new Prisma.Decimal(data.monthlySalary),
              effectiveFrom: dateOnly(data.salaryEffectiveFrom),
              branch: { connect: { id: data.branchId } },
            },
          },

          schedules: {
            create: {
              startTime: data.startTime,
              endTime: data.endTime,
              effectiveFrom: dateOnly(data.scheduleEffectiveFrom),
            },
          },
        },

        select: {
          id: true,
          employeeCode: true,
          department: true,
          designation: true,
          joiningDate: true,
          employmentStatus: true,

          user: {
            select: {
              id: true,
              name: true,
              email: true,
              isActive: true,
              roles: true,
            },
          },

          compensation: {
            select: {
              id: true,
              monthlySalary: true,
              effectiveFrom: true,
              effectiveTo: true,
            },
          },

          schedules: {
            select: {
              id: true,
              startTime: true,
              endTime: true,
              effectiveFrom: true,
              effectiveTo: true,
            },
          },
        },
      });

      // Audit: who created which account (no password; salary amount is in the salary history).
      await writeAudit(tx, {
        actorId: actor.id,
        action: "EMPLOYEE_CREATED",
        entityType: "User",
        entityId: authUserId,
        metadata: {
          employeeId: created.id,
          employeeCode: created.employeeCode,
          name: normalizedName,
          email: normalizedEmail,
          roles: data.roles,
          branchId: data.branchId,
          additionalBranchIds,
        },
      });

      return created;
    });

    return employee;
  } catch (error) {
    /*
     * Step 3:
     * Prisma transaction failed, therefore the Better Auth user
     * must be compensated/removed.
     */
    await cleanupAuthUser(authUserId);

    /*
     * Expected database uniqueness errors can happen despite
     * the preflight checks because another request may have created
     * the same record concurrently.
     */
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        const target = Array.isArray(error.meta?.target)
          ? error.meta.target.join(",")
          : String(error.meta?.target ?? "");

        if (target.includes("employeeCode")) {
          throw new ApiError(
            "EMPLOYEE_CODE_EXISTS",
            "An employee with this employee code already exists.",
            409,
          );
        }

        if (target.includes("email")) {
          throw new ApiError(
            "EMAIL_ALREADY_EXISTS",
            "This email address is already associated with another account.",
            409,
          );
        }
      }
    }

    logError("employee.create", error);

    throw new ApiError(
      "EMPLOYEE_CREATE_FAILED",
      "The employee account could not be created. Please try again.",
      500,
    );
  }
}

type EmployeeActor = {
  id: string;
  employeeId: string | null;
  roles: ROLES[];
};

export async function updateEmployee(
  employeeId: string,
  data: EditEmployeeFormValues,
  actor: EmployeeActor,
) {
  const email = data.email.trim().toLowerCase();
  const name = data.name.trim();
  const employeeCode = data.employeeCode.trim().toUpperCase();

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Employee" WHERE id = ${employeeId} FOR UPDATE`;
    const employee = await tx.employee.findUnique({
      where: {
        id: employeeId,
      },

      select: {
        id: true,
        userId: true,
        employmentStatus: true,
        // Previous values, for the audit "from → to".
        employeeCode: true,
        department: true,
        designation: true,
        joiningDate: true,

        user: {
          select: {
            name: true,
            email: true,
            isActive: true,
            roles: true,
            branchId: true,
          },
        },
      },
    });

    if (!employee) {
      throw new ApiError("NOT_FOUND", "Employee not found.", 404);
    }

    /*
     * Admin protection: a non-admin cannot edit an existing ADMIN account
     * (details, roles, status or password) and cannot grant ADMIN to anyone,
     * including themselves.
     */
    assertCanManageAccount(actor.roles, employee.user.roles);
    assertCanAssignRoles(actor.roles, data.roles);

    // The primary branch is fixed once set: records stay with the branch they were created in.
    const currentBranchId = employee.user.branchId;

    if (currentBranchId !== null && data.branchId !== currentBranchId) {
      throw new ApiError(
        "BAD_REQUEST",
        "An employee's primary branch cannot be changed.",
        400,
      );
    }

    // Only an account without a branch may get one assigned (once).
    if (currentBranchId === null) {
      if (!hasPermission(actor.roles, "BRANCH_ACCESS_MANAGE")) {
        throw new ApiError(
          "FORBIDDEN",
          "You do not have permission to assign an employee's primary branch.",
          403,
        );
      }

      await assertActiveBranch(tx, data.branchId);
    }

    /*
     * Role changes require the stronger permission.
     */
    const rolesChanged =
      JSON.stringify([...employee.user.roles].sort()) !==
      JSON.stringify([...data.roles].sort());

    if (
      rolesChanged &&
      !actor.roles.some((role) =>
        ROLE_PERMISSIONS[role].includes("EMPLOYEE_ROLE_MANAGE"),
      )
    ) {
      throw new ApiError(
        "ROLE_ASSIGNMENT_FORBIDDEN",
        "You do not have permission to manage employee roles.",
        403,
      );
    }

    /*
     * Password changes require credential-management permission.
     */
    if (
      data.password &&
      !actor.roles.some((role) =>
        ROLE_PERMISSIONS[role].includes("EMPLOYEE_CREDENTIAL_MANAGE"),
      )
    ) {
      throw new ApiError(
        "FORBIDDEN",
        "You do not have permission to change employee passwords.",
        403,
      );
    }

    /*
     * Do not allow someone to change their own account
     * into an inactive/terminated state through this form.
     */
    if ((data.employmentStatus !== employee.employmentStatus || employee.user.isActive !== (data.employmentStatus === "ACTIVE"))
      && !hasPermission(actor.roles, "EMPLOYEE_DEACTIVE")) {
      throw new ApiError("FORBIDDEN", "You do not have permission to change account access.", 403);
    }
    if (
      actor.employeeId === employeeId &&
      data.employmentStatus !== employee.employmentStatus
    ) {
      throw new ApiError(
        "SELF_DEACTIVATION_NOT_ALLOWED",
        "You cannot change your own employment status.",
        403,
      );
    }

    /*
     * Email uniqueness.
     */
    if (email !== employee.user.email) {
      const existingUser = await tx.user.findUnique({
        where: {
          email,
        },
        select: {
          id: true,
        },
      });

      if (existingUser && existingUser.id !== employee.userId) {
        throw new ApiError(
          "EMAIL_ALREADY_EXISTS",
          "This email address is already associated with another account.",
          409,
        );
      }
    }

    /*
     * Update User + Employee as one logical transaction.
     */
    await tx.user.update({
      where: {
        id: employee.userId,
      },

      data: {
        name,
        email,
        isActive: data.employmentStatus === "ACTIVE",
        ...(currentBranchId === null ? { branchId: data.branchId } : {}),
        roles: {
          set: data.roles,
        },
      },
    });

    /*
     * Extra branches (view/work access). Saved in this same transaction.
     * Only BRANCH_ACCESS_MANAGE (admin) may change them; newly added ones must be active.
     */
    const primaryBranchId = currentBranchId ?? data.branchId;
    const nextExtraIds = [...new Set(data.additionalBranchIds)].filter(
      (id) => id !== primaryBranchId,
    );

    const currentExtra = await tx.userBranchAccess.findMany({
      where: { userId: employee.userId },
      select: { branchId: true },
    });
    const currentExtraIds = new Set(currentExtra.map((access) => access.branchId));

    const addedBranchIds = nextExtraIds.filter((id) => !currentExtraIds.has(id));
    const removedBranchIds = [...currentExtraIds].filter((id) => !nextExtraIds.includes(id));

    if (addedBranchIds.length > 0 || removedBranchIds.length > 0) {
      if (!hasPermission(actor.roles, "BRANCH_ACCESS_MANAGE")) {
        throw new ApiError(
          "FORBIDDEN",
          "You do not have permission to change an employee's branch access.",
          403,
        );
      }

      if (addedBranchIds.length > 0) {
        const activeAdded = await tx.branch.count({
          where: { id: { in: addedBranchIds }, isActive: true },
        });

        if (activeAdded !== addedBranchIds.length) {
          throw new ApiError(
            "BAD_REQUEST",
            "One or more selected branches do not exist or are inactive.",
            400,
          );
        }

        await tx.userBranchAccess.createMany({
          data: addedBranchIds.map((branchId) => ({ userId: employee.userId, branchId })),
        });
      }

      if (removedBranchIds.length > 0) {
        await tx.userBranchAccess.deleteMany({
          where: { userId: employee.userId, branchId: { in: removedBranchIds } },
        });
      }

      await writeAudit(tx, {
        actorId: actor.id,
        action: "EMPLOYEE_BRANCH_ACCESS_UPDATED",
        entityType: "User",
        entityId: employee.userId,
        metadata: { employeeId, addedBranchIds, removedBranchIds },
      });
    }

    await tx.employee.update({
      where: {
        id: employeeId,
      },

      data: {
        employeeCode,
        department: data.department,
        designation: data.designation.trim() || null,
        joiningDate: dateOnly(data.joiningDate),
        employmentStatus: data.employmentStatus,
      },
    });

    /*
     * Optional password update.
     */
    const revokeSessions = Boolean(data.password) || data.employmentStatus !== "ACTIVE" || !employee.user.isActive || employee.employmentStatus !== "ACTIVE";
    if (data.password) {
      const passwordHash = await hashPassword(data.password);

      const credentialAccount = await tx.account.findFirst({
        where: {
          userId: employee.userId,
          providerId: "credential",
        },

        select: {
          id: true,
        },
      });

      if (!credentialAccount) {
        throw new ApiError(
          "BAD_REQUEST",
          "This account does not have a password credential.",
          400,
        );
      }

      await tx.account.update({
        where: {
          id: credentialAccount.id,
        },

        data: {
          password: passwordHash,
        },
      });

    }

    if (revokeSessions) {
      await tx.session.deleteMany({
        where: {
          userId: employee.userId,
        },
      });
    }

    // Audit: only the fields that changed (from → to). Passwords are recorded as a fact only.
    const before = {
      name: employee.user.name,
      email: employee.user.email,
      employeeCode: employee.employeeCode,
      department: employee.department,
      designation: employee.designation,
      joiningDate: employee.joiningDate?.toISOString().slice(0, 10) ?? null,
      employmentStatus: employee.employmentStatus,
      roles: [...employee.user.roles].sort().join(", "),
      branchId: currentBranchId,
    };
    const after = {
      name,
      email,
      employeeCode,
      department: data.department,
      designation: data.designation.trim() || null,
      joiningDate: data.joiningDate || null,
      employmentStatus: data.employmentStatus,
      roles: [...data.roles].sort().join(", "),
      branchId: currentBranchId ?? data.branchId,
    };
    const changes = Object.fromEntries(
      (Object.keys(before) as (keyof typeof before)[])
        .filter((key) => String(before[key] ?? "") !== String(after[key] ?? ""))
        .map((key) => [key, { from: before[key], to: after[key] }]),
    );

    if (Object.keys(changes).length > 0) {
      await writeAudit(tx, {
        actorId: actor.id,
        action: rolesChanged ? "EMPLOYEE_ROLES_CHANGED" : "EMPLOYEE_UPDATED",
        entityType: "User",
        entityId: employee.userId,
        metadata: { employeeId, changes },
      });
    }

    if (data.password) {
      await writeAudit(tx, {
        actorId: actor.id,
        action: "EMPLOYEE_PASSWORD_RESET",
        entityType: "User",
        entityId: employee.userId,
        metadata: { employeeId, sessionsRevoked: true },
      });
    }

    const updated = await tx.employee.findUniqueOrThrow({
      where: {
        id: employeeId,
      },

      select: {
        id: true,
        employeeCode: true,
        department: true,
        designation: true,
        joiningDate: true,
        employmentStatus: true,

        user: {
          select: {
            id: true,
            name: true,
            email: true,
            isActive: true,
            roles: true,
          },
        },
      },
    });
    return { updated, refreshAccess: revokeSessions || rolesChanged || addedBranchIds.length > 0 || removedBranchIds.length > 0 };
  });
  if (result.refreshAccess) await refreshChatAccess(result.updated.user.id);
  return result.updated;
}

export async function changeEmployeeSalary(
  employeeId: string,
  data: CompensationInput,
  actorId: string,
) {
  const effectiveFrom = dateOnly(data.salaryEffectiveFrom);

  return prisma.$transaction(async (tx) => {
    const employee = await tx.employee.findUnique({
      where: {
        id: employeeId,
      },
      select: {
        id: true,
        userId: true,
        user: { select: { branchId: true } },
      },
    });

    if (!employee) {
      throw new ApiError("NOT_FOUND", "Employee not found.", 404);
    }

    // Salary is recorded against the employee's (fixed) primary branch.
    const branchId = employee.user.branchId;

    if (!branchId) {
      throw new ApiError(
        "BAD_REQUEST",
        "This employee has no primary branch, so a salary cannot be recorded.",
        400,
      );
    }

    const latest = await tx.employeeCompensation.findFirst({
      where: {
        employeeId,
      },

      orderBy: {
        effectiveFrom: "desc",
      },
    });

    if (latest && effectiveFrom <= latest.effectiveFrom) {
      throw new ApiError(
        "CONFLICT",
        "The new salary effective date must be later than the current salary record.",
        409,
      );
    }

    if (latest) {
      const effectiveTo = new Date(effectiveFrom);

      effectiveTo.setUTCDate(effectiveTo.getUTCDate() - 1);

      await tx.employeeCompensation.update({
        where: {
          id: latest.id,
        },

        data: {
          effectiveTo,
        },
      });
    }

    const compensation = await tx.employeeCompensation.create({
      data: {
        employeeId,
        branchId,

        monthlySalary: new Prisma.Decimal(data.monthlySalary),

        effectiveFrom,
      },

      select: {
        id: true,
        monthlySalary: true,
        effectiveFrom: true,
        effectiveTo: true,
      },
    });

    // Audit (Activity page is admin-only, so the amounts may be shown there).
    await writeAudit(tx, {
      actorId,
      action: "EMPLOYEE_SALARY_CHANGED",
      entityType: "User",
      entityId: employee.userId,
      metadata: {
        employeeId,
        from: latest?.monthlySalary.toString() ?? null,
        to: compensation.monthlySalary.toString(),
        effectiveFrom: data.salaryEffectiveFrom,
      },
    });

    return compensation;
  });
}

export async function changeEmployeeSchedule(
  employeeId: string,
  data: WorkScheduleInput,
  actorId: string,
) {
  const effectiveFrom = dateOnly(data.scheduleEffectiveFrom);

  return prisma.$transaction(async (tx) => {
    const employee = await tx.employee.findUnique({
      where: {
        id: employeeId,
      },

      select: {
        id: true,
        userId: true,
      },
    });

    if (!employee) {
      throw new ApiError("NOT_FOUND", "Employee not found.", 404);
    }

    const latest = await tx.employeeWorkSchedule.findFirst({
      where: {
        employeeId,
      },

      orderBy: {
        effectiveFrom: "desc",
      },
    });

    if (latest && effectiveFrom <= latest.effectiveFrom) {
      throw new ApiError(
        "CONFLICT",
        "The new schedule effective date must be later than the current schedule record.",
        409,
      );
    }

    if (latest) {
      const effectiveTo = new Date(effectiveFrom);

      effectiveTo.setUTCDate(effectiveTo.getUTCDate() - 1);

      await tx.employeeWorkSchedule.update({
        where: {
          id: latest.id,
        },

        data: {
          effectiveTo,
        },
      });
    }

    await writeAudit(tx, {
      actorId,
      action: "EMPLOYEE_SCHEDULE_CHANGED",
      entityType: "User",
      entityId: employee.userId,
      metadata: {
        employeeId,
        from: latest ? `${latest.startTime}-${latest.endTime}` : null,
        to: `${data.startTime}-${data.endTime}`,
        effectiveFrom: data.scheduleEffectiveFrom,
      },
    });

    return tx.employeeWorkSchedule.create({
      data: {
        employeeId,
        startTime: data.startTime,
        endTime: data.endTime,
        effectiveFrom,
      },

      select: {
        id: true,
        startTime: true,
        endTime: true,
        effectiveFrom: true,
        effectiveTo: true,
      },
    });
  });
}
