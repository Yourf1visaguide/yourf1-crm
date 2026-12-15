import { expect, it, vi } from "vitest";
import { ROLES } from "@/prisma/generated/prisma/enums";
import { PERMISSIONS } from "./permissions";
import { hasPermission as clientPermission } from "./has-permission-client";
import { hasPermission } from "./branch-access";
import { resolveBranchContext } from "./resolve-branch-context";

vi.mock("@/lib/prisma", () => ({
  prisma: { branch: { findUnique: async () => ({ isActive: true }) } },
}));

it.each(Object.values(ROLES))("%s uses consistent permissions and respects branch scope", async (role) => {
  const actor = { roles: [role], branchId: "primary", branchAccesses: [{ branchId: "extra" }] };
  for (const permission of Object.values(PERMISSIONS)) {
    expect(clientPermission(actor.roles, permission)).toBe(hasPermission(actor.roles, permission));
  }
  for (const id of ["primary", "extra"]) {
    await expect(resolveBranchContext(actor, id)).resolves.toMatchObject({ branchId: id });
  }
  actor.branchAccesses = [];
  for (const id of ["extra", "other", "all"]) {
    const request = resolveBranchContext(actor, id);
    if (role === ROLES.ADMIN) {
      await expect(request).resolves.toMatchObject({ mode: id === "all" ? "ALL" : "SINGLE" });
    } else {
      await expect(request).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  }
});
