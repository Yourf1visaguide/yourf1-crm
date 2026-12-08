import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  client: { findUnique: vi.fn() }, conversationMessage: { findUnique: vi.fn(), updateMany: vi.fn() },
  branchIntegrationEndpoint: { findMany: vi.fn() }, $transaction: vi.fn(),
}));
const post = vi.hoisted(() => vi.fn());
const confirm = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("./whatsapp-acceptance", () => ({ confirmWhatsAppAcceptance: confirm }));
vi.mock("@/features/branch-integrations/services/branch-integration-service", () => ({ getDecryptedIntegrationCredentials: () => ({ credentials: { accessToken: "test" } }) }));
vi.mock("@/features/integrations/providers/meta/whatsapp-cloud-api", () => ({ WhatsAppApiError: class extends Error {}, postWhatsAppMessage: post, uploadWhatsAppMedia: vi.fn() }));
import { sendWhatsAppMessage, type SendWhatsAppInput } from "./send-whatsapp-message";

const content = { type: "template", name: "appointment", language: "en_US" } as const;
const input: SendWhatsAppInput = { content, to: { clientId: "client" }, sender: { type: "user", userId: "staff" }, idempotencyKey: "inbox:staff:sample" };
beforeEach(() => {
  vi.resetAllMocks();
  db.client.findUnique.mockResolvedValue({ id: "client", branchId: "branch", branch: { isActive: true }, normalizedPhone: "+919876543210", conversation: { id: "thread" } });
  db.branchIntegrationEndpoint.findMany.mockResolvedValue([{ id: "endpoint", providerEndpointId: "123456" }]);
  db.conversationMessage.findUnique.mockResolvedValue(null);
  db.$transaction.mockImplementation(async (work) => work({ conversation: { upsert: () => ({ id: "thread" }) }, conversationMessage: { create: () => ({ id: "outbound" }) } }));
});
describe("WhatsApp retries", () => {
  it.each(["recipient", "content"])("rejects a key reused with different %s", async (kind) => {
    db.conversationMessage.findUnique.mockResolvedValue({ conversationId: kind === "recipient" ? "other" : "thread",
      status: "FAILED", sentById: "staff", entityType: null, entityId: null, details: { sentBy: "user", content: kind === "content" ? {} : content } });
    await expect(sendWhatsAppMessage(input)).rejects.toMatchObject({ status: 409 });
    expect(post).not.toHaveBeenCalled();
  });
  it.each(["network", "commit"])("keeps an uncertain %s result pending for reconciliation", async (failure) => {
    if (failure === "network") post.mockRejectedValue(new TypeError("timeout"));
    else { post.mockResolvedValue("wamid-test"); confirm.mockRejectedValue(new Error("database unavailable")); }
    await expect(sendWhatsAppMessage(input)).rejects.toMatchObject({ code: "DELIVERY_PENDING", retryable: false });
    expect(post).toHaveBeenCalledOnce();
    expect(post.mock.calls[0][2].biz_opaque_callback_data).toMatch(/^outbound:/);
    expect(db.conversationMessage.updateMany).not.toHaveBeenCalled();
  });
});
