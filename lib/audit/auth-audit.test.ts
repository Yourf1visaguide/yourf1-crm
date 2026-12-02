import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { describe, expect, it, vi } from "vitest";

// The hooks write with the real prisma client; here it is replaced by an in-memory list.
const audit = vi.hoisted(() => ({ rows: [] as { action: string; actorId: string | null; metadata: Record<string, unknown> }[] }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    auditLog: {
      create: async ({ data }: { data: (typeof audit.rows)[number] }) => {
        audit.rows.push(data);
        return data;
      },
    },
    user: {
      findFirst: async () => null,
      findUnique: async () => ({ branchId: "branch-1" }),
    },
  },
}));

const { authAuditAfter, authAuditBefore } = await import("./auth-audit");

const BASE = "http://localhost:3000";
const auth = betterAuth({
  baseURL: BASE,
  secret: "test-secret-for-auth-audit-hooks-0123456789",
  database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),
  emailAndPassword: { enabled: true },
  hooks: { before: authAuditBefore, after: authAuditAfter },
  logger: { disabled: true },
});

function post(path: string, body: unknown, cookie?: string) {
  return auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: BASE,
        "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0",
        "x-forwarded-for": "203.0.113.7, 10.0.0.1",
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

describe("sign-in audit hooks (real better-auth, in-memory database)", () => {
  it("records a failed sign-in, a sign-in and a sign-out", async () => {
    await auth.api.signUpEmail({ body: { email: "asha@example.com", password: "correct-horse-1", name: "Asha" } });

    const failed = await post("/sign-in/email", { email: "Asha@Example.com", password: "wrong-password" });
    expect(failed.status).toBe(401);
    const failedRow = audit.rows.at(-1);
    expect(failedRow?.action).toBe("LOGIN_FAILED");
    // Typed identifier, IP (first x-forwarded-for entry) and browser; never the password.
    expect(failedRow?.metadata).toMatchObject({ identifier: "asha@example.com", ip: "203.0.113.7", method: "email" });
    expect(JSON.stringify(failedRow)).not.toContain("wrong-password");

    const ok = await post("/sign-in/email", { email: "asha@example.com", password: "correct-horse-1" });
    expect(ok.status).toBe(200);
    const okRow = audit.rows.at(-1);
    expect(okRow?.action).toBe("LOGIN_SUCCEEDED");
    expect(okRow?.actorId).toBeTruthy();
    expect(okRow?.metadata).toMatchObject({ branchId: "branch-1", ip: "203.0.113.7" });

    const cookie = (ok.headers.getSetCookie?.() ?? [ok.headers.get("set-cookie") ?? ""]).map((value) => value.split(";")[0]).join("; ");
    const out = await post("/sign-out", {}, cookie);
    expect(out.status).toBe(200);
    expect(audit.rows.at(-1)?.action).toBe("LOGOUT");
  });
});
