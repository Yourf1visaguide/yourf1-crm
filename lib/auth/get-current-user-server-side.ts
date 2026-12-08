import { cache } from "react";
import { canUseAccount } from "@/lib/auth/account-status";
// lib/auth/get-current-user.ts

import "server-only";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const getCurrentUser = cache(async function getCurrentUser() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    return null;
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
      branch: { select: { name: true, isActive: true } },
      branchAccesses: { select: { branchId: true } },

      employee: {
        select: {
          id: true,
          employeeCode: true,
          department: true,
          designation: true,
          joiningDate: true,
          employmentStatus: true,
        },
      },
    },
  });

  if (!user || !canUseAccount(user)) {
    return null;
  }

  // Non-admins cannot use the app while their primary branch is inactive.
  const branchLocked =
    Boolean(user.branch && !user.branch.isActive) && !user.roles.includes("ADMIN");

  return { ...user, branchLocked };
});
