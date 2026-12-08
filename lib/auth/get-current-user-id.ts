import "server-only";

import { headers } from "next/headers";
import { canUseAccount } from "./account-status";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

export async function getCurrentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isActive: true, employee: { select: { employmentStatus: true } } },
  });
  return canUseAccount(user) ? session.user.id : null;
}
