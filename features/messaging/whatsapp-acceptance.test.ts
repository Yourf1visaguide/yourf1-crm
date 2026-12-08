import { expect, it, vi } from "vitest";

const tx = vi.hoisted(() => ({
  conversationMessage: { updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
  conversation: { updateMany: vi.fn() },
}));
const audit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: (work: (db: typeof tx) => unknown) => work(tx) } }));
vi.mock("@/lib/audit/audit", () => ({ writeAudit: audit }));
import { confirmWhatsAppAcceptance } from "./whatsapp-acceptance";

it("records acceptance once when a signed receipt and the send response both arrive", async () => {
  tx.conversationMessage.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
  tx.conversationMessage.findUniqueOrThrow.mockResolvedValue({
    conversation: { branchId: "branch", clientId: "client" }, conversationId: "thread", sentById: "staff",
    body: "hello", details: { sentBy: "staff", content: { type: "text", text: "hello" } },
  });
  const at = new Date();
  await confirmWhatsAppAcceptance("message", "attempt", "endpoint", "provider-id", at);
  await confirmWhatsAppAcceptance("message", "attempt", "endpoint", "provider-id", at);
  expect(tx.conversationMessage.updateMany.mock.calls[0][0].where).toMatchObject({
    id: "message", endpointId: "endpoint", status: "PENDING", externalMessageId: null,
    details: { path: ["attempt"], equals: "attempt" },
  });
  expect(audit).toHaveBeenCalledTimes(1);
});
