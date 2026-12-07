// No "server-only" import: lib/auth.ts (which uses this) is also loaded by scripts/create-admin.ts
// outside Next.js, where that marker throws. It is still only ever imported by server code.
import { createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";

import { prisma } from "@/lib/prisma";

import { requestInfoFromHeaders } from "./request-info";

/**
 * Sign-in / sign-out / password change records for the Activity page.
 * Never stores passwords. A failed sign-in keeps the typed email/username (so repeated attempts
 * on one account are visible), the IP and the browser. Auditing must never block a login, so
 * errors are only logged.
 */
const SIGN_IN_PATHS = new Set(["/sign-in/email", "/sign-in/username"]);

type HookContext = {
  path: string;
  headers?: Headers;
  body?: unknown;
};

function clientInfo(ctx: HookContext) {
  return requestInfoFromHeaders(ctx.headers);
}

function typedIdentifier(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const value = (body as Record<string, unknown>).email ?? (body as Record<string, unknown>).username;
  return typeof value === "string" ? value.trim().toLowerCase().slice(0, 120) : null;
}

async function record(action: string, userId: string | null, metadata: Record<string, unknown>) {
  try {
    // Sign-ins belong to the person's primary branch (header branch filter on the Activity page).
    const user = userId ? await prisma.user.findUnique({ where: { id: userId }, select: { branchId: true } }) : null;
    const branch = user?.branchId ? { branchId: user.branchId } : {};
    await prisma.auditLog.create({
      data: { actorId: userId, action, entityType: "User", entityId: userId ?? "unknown", metadata: { ...metadata, ...branch } as object },
    });
  } catch (error) {
    console.error("[audit] could not record", action, error instanceof Error ? error.message : error);
  }
}

/** Before: sign-out (the session is still readable here). */
export const authAuditBefore = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== "/sign-out") return;
  const session = await getSessionFromCtx(ctx).catch(() => null);
  if (session?.user?.id) {
    await record("LOGOUT", session.user.id, clientInfo(ctx));
    // Close their live chat connections now (other signed-in devices reconnect with a new ticket).
    const { kickUser } = await import("@/lib/realtime/publish");
    await kickUser(session.user.id);
  }
});

/** After: sign-in succeeded / failed, password changed. */
export const authAuditAfter = createAuthMiddleware(async (ctx) => {
  if (SIGN_IN_PATHS.has(ctx.path)) {
    const newSession = ctx.context.newSession;
    if (newSession?.user?.id) {
      await record("LOGIN_SUCCEEDED", newSession.user.id, { method: ctx.path.replace("/sign-in/", ""), ...clientInfo(ctx) });
      return;
    }
    if (isAPIError(ctx.context.returned)) {
      const identifier = typedIdentifier(ctx.body);
      const user = identifier
        ? await prisma.user.findFirst({ where: { OR: [{ email: identifier }, { username: identifier }] }, select: { id: true } }).catch(() => null)
        : null;
      await record("LOGIN_FAILED", user?.id ?? null, { identifier, method: ctx.path.replace("/sign-in/", ""), ...clientInfo(ctx) });
    }
    return;
  }

  if (ctx.path === "/change-password" && !isAPIError(ctx.context.returned)) {
    const session = ctx.context.session ?? (await getSessionFromCtx(ctx).catch(() => null));
    if (session?.user?.id) await record("PASSWORD_CHANGED", session.user.id, clientInfo(ctx));
  }
});
