import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth/require-permission", () => ({ requirePermission: vi.fn() }));
vi.mock("@/lib/auth/resolve-branch-context", () => ({ resolveRequestBranchContext: vi.fn() }));

import { ROLES } from "@/prisma/generated/prisma/enums";
import { departmentsOf } from "../routing";
import { conversationScopeWhere } from "./conversation-access";

const actor = { id: "me" } as Parameters<typeof conversationScopeWhere>[0]["actor"];

describe("who sees which chats", () => {
  it("Reception / Admin: every chat of the branch", () => {
    expect(conversationScopeWhere({ actor, canReadAll: true, readsAssigned: true, departments: [] })).toEqual({});
  });

  it("Filing / Teaching / Finance: only chats routed to their department", () => {
    expect(conversationScopeWhere({ actor, canReadAll: false, readsAssigned: false, departments: departmentsOf([ROLES.FILING]) })).toEqual({
      OR: [{ assignedDepartment: { in: ["FILING"] } }],
    });
    expect(departmentsOf([ROLES.TEACHER])).toEqual(["TEACHING"]);
    expect(departmentsOf([ROLES.FINANCE])).toEqual(["FINANCE"]);
    expect(departmentsOf([ROLES.RECEPTION, ROLES.COUNSELOR])).toEqual([]);
  });

  it("Telecaller / counsellor: only their assigned leads' chats (routing does not widen it)", () => {
    const where = conversationScopeWhere({ actor, canReadAll: false, readsAssigned: true, departments: [] });
    expect(where.OR).toHaveLength(1);
    expect(JSON.stringify(where)).not.toContain("assignedDepartment");
  });

  it("no inbox scope at all matches nothing", () => {
    expect(conversationScopeWhere({ actor, canReadAll: false, readsAssigned: false, departments: [] })).toEqual({ id: { in: [] } });
  });
});
