/**
 * READ-ONLY health check for staff accounts. Changes nothing.
 *   npx tsx scripts/check-staff-accounts.ts
 *
 * Lists sign-in accounts that have NO employee record. Such an account counts as branch staff
 * (Settings → Branches) and blocks its e-mail ("already exists"), but never shows in People →
 * Users, because that list is built from employee records. It happens when creating an employee
 * stops halfway (account made, employee record not).
 *
 * Fix per account (decide case by case): deactivate/delete it, or create the employee record.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main() {
  const { prisma } = await import("../lib/prisma");

  const orphans = await prisma.user.findMany({
    where: { employee: { is: null } },
    orderBy: { createdAt: "asc" },
    select: { email: true, name: true, roles: true, isActive: true, createdAt: true, branch: { select: { name: true } } },
  });

  if (orphans.length === 0) {
    console.log("OK: every account has an employee record.");
  } else {
    console.log(`${orphans.length} account(s) without an employee record:\n`);
    for (const user of orphans) {
      console.log(
        `- ${user.email} | ${user.name} | ${user.roles.join(", ") || "no role"} | branch: ${user.branch?.name ?? "none"} | ${user.isActive ? "active" : "inactive"} | created ${user.createdAt.toISOString().slice(0, 10)}`,
      );
    }
    console.log("\nAdmins created by scripts/create-admin.ts may appear here; that is expected for them.");
  }
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
