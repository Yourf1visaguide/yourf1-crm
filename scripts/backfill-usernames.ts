/**
 * Gives every account without a username one made from its e-mail ("asha.k@yourf1.in" -> "asha.k").
 * Usernames are used for @mentions in profile notes and to show people on the Activity page.
 * New accounts get theirs automatically (lib/auth/username.ts); this is for accounts made before.
 *
 * SAFE BY DEFAULT: without --apply it only reports what it would change.
 *   npx tsx scripts/backfill-usernames.ts           # dry run (no changes)
 *   npx tsx scripts/backfill-usernames.ts --apply   # write the changes
 *
 * Never changes an existing username. Clashes get a number (asha, asha2...).
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main() {
  const apply = process.argv.includes("--apply");
  const { prisma } = await import("../lib/prisma");
  const { firstFreeUsername, usernameBase } = await import("../lib/auth/username");

  const users = await prisma.user.findMany({ select: { id: true, email: true, username: true }, orderBy: { createdAt: "asc" } });
  const taken = new Set(users.map((user) => user.username).filter((name): name is string => Boolean(name)));

  const changes: { id: string; email: string; username: string }[] = [];
  for (const user of users) {
    if (user.username) continue;
    const username = firstFreeUsername(usernameBase(user.email), taken);
    taken.add(username);
    changes.push({ id: user.id, email: user.email, username });
  }

  if (changes.length === 0) {
    console.log("Every account already has a username. Nothing to do.");
    return;
  }
  for (const change of changes) console.log(`${change.email}  ->  @${change.username}`);

  if (!apply) {
    console.log(`\nDry run: ${changes.length} account(s) would get a username. Run with --apply to save.`);
    return;
  }

  // One transaction: all or none (the unique index stops any clash).
  await prisma.$transaction(changes.map((change) => prisma.user.update({ where: { id: change.id }, data: { username: change.username } })));
  console.log(`\nSaved ${changes.length} username(s).`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    const { prisma } = await import("../lib/prisma");
    await prisma.$disconnect();
  });
