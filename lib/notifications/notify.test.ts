import { beforeEach, expect, it, vi } from "vitest";
import { notificationTransaction, notify, type NotifyInput } from "./notify";

const publish = vi.hoisted(() => vi.fn());
vi.mock("@/lib/realtime/publish", () => ({ publishToUsers: publish }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: async (work: (tx: object) => Promise<unknown>) => work({
      notificationRule: { findUnique: async () => null },
      user: { findMany: async () => [{ id: "teacher" }, { id: "actor" }] },
      notification: { createMany: vi.fn(), upsert: vi.fn() },
    }),
  },
}));

const input: NotifyInput = {
  event: "TEACHING_ASSIGNED", actorId: "actor", assigneeIds: ["teacher", "actor"],
  branchId: "branch", title: "Private title", message: "Private message",
};

beforeEach(() => { publish.mockReset(); });

it("sends one content-free signal per recipient after successful work", async () => {
  publish.mockResolvedValue(false);
  const result = await notificationTransaction(async (tx) => {
    await notify(tx, input);
    await notify(tx, { ...input, dedupeKey: "reminder" });
    expect(publish).not.toHaveBeenCalled();
    return "saved";
  });
  expect(result).toBe("saved");
  expect(publish).toHaveBeenCalledTimes(1);
  expect(publish).toHaveBeenCalledWith(["teacher"], "notifications:changed", {});
});

it("discards pending signals on rollback", async () => {
  await expect(notificationTransaction(async (tx) => {
    await notify(tx, input);
    throw new Error("rollback");
  })).rejects.toThrow("rollback");
  expect(publish).not.toHaveBeenCalled();
});
