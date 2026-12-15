import { afterAll, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  status: "ACTIVE", enabled: true, headers: new Headers(),
  store: { user: [], session: [], account: [], verification: [] },
}));
vi.mock("better-auth/adapters/prisma", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return { prismaAdapter: () => memoryAdapter(state.store) };
});
vi.mock("next/headers", () => ({ headers: async () => state.headers }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: {
  findUnique: async () => ({ isActive: state.enabled, employee: { employmentStatus: state.status } }),
  findFirst: async () => null,
}, auditLog: { create: vi.fn() } } }));
vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
vi.stubEnv("BETTER_AUTH_SECRET", "isolated-test-auth-secret-12345678901234567890");
afterAll(() => vi.unstubAllEnvs());

it("blocks disabled staff at the actual email sign-in handler and rejects an existing cookie", { timeout: 20_000 }, async () => {
  const { auth } = await import("@/lib/auth");
  const { GET } = await import("@/app/api/me/status/route");
  const credentials = { email: "staff@example.test", password: "test-password" };
  await auth.api.signUpEmail({ body: { ...credentials, name: "Test Staff" } });
  const login = () => auth.handler(new Request("http://localhost:3000/api/auth/sign-in/email", {
    method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify(credentials),
  }));
  const active = await login();
  expect(active.status).toBe(200);
  state.headers.set("cookie", active.headers.getSetCookie().map(c => c.split(";")[0]).join("; "));
  expect((await GET()).status).toBe(204);
  for (const [status, enabled] of [["TERMINATED", true], ["INACTIVE", true], ["ACTIVE", false]] as const) {
    state.status = status;
    state.enabled = enabled;
    const disabled = await login();
    expect(disabled.status).toBe(403);
    expect(await disabled.json()).toMatchObject({ code: "ACCOUNT_DEACTIVATED" });
    expect(disabled.headers.get("set-cookie")).toBeNull();
    expect((await GET()).status).toBe(401);
  }
  state.store.session.splice(0);
  state.status = "ACTIVE";
  state.enabled = true;
  expect((await GET()).status).toBe(401);
  expect((await login()).status).toBe(200);
});
