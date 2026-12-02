// No "server-only": also used by scripts (create-admin, backfill-usernames) that run outside Next.js.
import type { PrismaClient } from "@/prisma/generated/prisma/client";

/**
 * Usernames are the part of the e-mail before "@" ("asha.k@yourf1.in" -> "asha.k"). They are used
 * for @mentions in notes and to show people on the Activity page (names repeat, usernames do not).
 * Rules match better-auth's username plugin: 3-30 characters, a-z 0-9 _ . (lowercase).
 * Set once when the account is created and never changed (immutableUsername), so mentions stay valid.
 */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;

/** "Asha.K+crm@x.com" -> "asha.k"; always 3-30 valid characters. */
export function usernameBase(email: string): string {
  const local = email.split("@")[0]?.split("+")[0] ?? "";
  let base = local
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^[._]+|[._]+$/g, "");
  if (base.length < USERNAME_MIN) base = `${base || "user"}_${"x".repeat(USERNAME_MIN)}`.slice(0, USERNAME_MIN + 2);
  return base.slice(0, USERNAME_MAX);
}

/** First free name: base, base2, base3... (suffix keeps the 30-character limit). */
export function firstFreeUsername(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const suffix = String(n);
    const candidate = `${base.slice(0, USERNAME_MAX - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** A free username for this e-mail. The unique index on user.username is the final guard. */
export async function pickUsername(db: Pick<PrismaClient, "user">, email: string): Promise<string> {
  const base = usernameBase(email);
  const rows = await db.user.findMany({
    where: { username: { startsWith: base.slice(0, USERNAME_MAX - 3) } },
    select: { username: true },
  });
  return firstFreeUsername(base, new Set(rows.map((row) => row.username).filter((name): name is string => Boolean(name))));
}
