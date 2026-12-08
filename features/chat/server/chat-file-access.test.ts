import { expect, it, vi } from "vitest";
import type { ChatActor } from "./chat-access";

const db = vi.hoisted(() => ({
  chatMessage: { findUnique: vi.fn() },
  user: { findFirst: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
import { getChatFile } from "./chat-service";

it("checks current partner access each time an existing attachment is opened", async () => {
  const file = { storageKey: "stored-file" };
  db.chatMessage.findUnique.mockResolvedValue({
    conversation: { userAId: "reader", userBId: "partner" }, file, deletedAt: null,
  });
  const actor = { id: "reader", chatBranches: ["primary"], seesEveryone: false } as ChatActor;
  db.user.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "partner" });
  await expect(getChatFile(actor, "message")).rejects.toThrow("not available");
  await expect(getChatFile(actor, "message")).resolves.toEqual(file);
  expect(db.user.findFirst).toHaveBeenCalledTimes(2);
});
