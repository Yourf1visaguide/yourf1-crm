import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ROLES } from "@/prisma/generated/prisma/enums";
import { REALTIME_EVENTS } from "@/lib/realtime/events";

const db = vi.hoisted(() => ({
  conversation: { findFirst: vi.fn() },
  user: { findMany: vi.fn() },
}));
const publish = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/realtime/publish", () => ({ publishToUsers: publish }));

import { publishInboxChange } from "./inbox-realtime";

const account = { isActive: true, employee: { employmentStatus: "ACTIVE" }, branchId: "main",
  branch: { isActive: true }, branchAccesses: [], leadAssignedTo: [] };
const conversation = { id: "thread", branchId: "main", assignedToId: "direct", leadId: "lead", clientId: "client" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("REALTIME_SECRET", "isolated-test-realtime-key-0123456789");
  db.conversation.findFirst.mockResolvedValue(conversation);
});
afterEach(() => vi.unstubAllEnvs());

it("sends only to active accounts entitled to read the branch and conversation", async () => {
  db.user.findMany.mockResolvedValue([
    { ...account, id: "admin", roles: [ROLES.ADMIN], branchId: "elsewhere" },
    { ...account, id: "reception", roles: [ROLES.RECEPTION] },
    { ...account, id: "other-branch", roles: [ROLES.RECEPTION], branchId: "elsewhere" },
    { ...account, id: "branch-locked", roles: [ROLES.RECEPTION], branch: { isActive: false } },
    { ...account, id: "disabled", roles: [ROLES.RECEPTION], isActive: false },
    { ...account, id: "terminated", roles: [ROLES.RECEPTION], employee: { employmentStatus: "TERMINATED" } },
    { ...account, id: "direct", roles: [ROLES.TELECALLER] },
    { ...account, id: "assigned", roles: [ROLES.COUNSELOR], leadAssignedTo: [{ id: "assignment" }],
      branchId: "elsewhere", branchAccesses: [{ branchId: "main" }] },
    { ...account, id: "unassigned", roles: [ROLES.TELECALLER] },
    { ...account, id: "teacher", roles: [ROLES.TEACHER] },
  ]);

  await publishInboxChange({ messageId: "message" });
  expect(db.conversation.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { messages: { some: { id: "message" } } } }));
  expect(db.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
    select: expect.objectContaining({ leadAssignedTo: expect.objectContaining({
      where: { endedAt: null, OR: [{ lead: { clientId: "client" } }, { leadId: "lead" }] },
    }) }),
  }));
  expect(publish).toHaveBeenCalledOnce();
  expect(publish).toHaveBeenCalledWith(["admin", "reception", "direct", "assigned"], REALTIME_EVENTS.inboxChanged,
    { conversationId: "thread", scope: "conversation" });
});

it("a chat routed to Filing also reaches the branch's Filing staff, not Teaching or Finance", async () => {
  db.conversation.findFirst.mockResolvedValue({ ...conversation, assignedDepartment: "FILING" });
  db.user.findMany.mockResolvedValue([
    { ...account, id: "filing", roles: [ROLES.FILING] },
    { ...account, id: "filing-other-branch", roles: [ROLES.FILING], branchId: "elsewhere" },
    { ...account, id: "teacher", roles: [ROLES.TEACHER] },
    { ...account, id: "finance", roles: [ROLES.FINANCE] },
  ]);
  await publishInboxChange({ conversationId: "thread" });
  expect(publish).toHaveBeenCalledWith(["filing"], REALTIME_EVENTS.inboxChanged, { conversationId: "thread", scope: "conversation" });
});

it("leaves the saved change successful when realtime is unavailable", async () => {
  db.user.findMany.mockResolvedValue([{ ...account, id: "reception", roles: [ROLES.RECEPTION] }]);
  publish.mockRejectedValueOnce(new Error("socket offline"));
  await expect(publishInboxChange({ conversationId: "thread" }, "messages")).resolves.toBeUndefined();
  expect(publish).toHaveBeenCalledWith(["reception"], REALTIME_EVENTS.inboxChanged, { conversationId: "thread", scope: "messages" });
});
