-- Lead channels foundation (WhatsApp, Facebook/Instagram Lead Ads, Sukam IVR):
--   * WhatsAppConversation/WhatsAppMessage -> Conversation/ConversationMessage
--     (one conversation per customer per branch, messages tagged by channel)
--   * InboundEvent (webhook event log) and LeadSourceRef (where an auto lead came from)
--   * LeadAssignment: system (auto) assignments without a human "assigned by"
--   * IntegrationProvider: META_LEAD_ADS; endpoint health fields; phoneNumber optional
BEGIN;

-- Safety: the old WhatsApp tables are replaced, not converted. They were empty when this
-- migration was written; stop instead of losing data if that is no longer true.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "WhatsAppConversation") OR EXISTS (SELECT 1 FROM "WhatsAppMessage") THEN
    RAISE EXCEPTION 'WhatsAppConversation/WhatsAppMessage contain rows; migrate them before running this migration.';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
CREATE TYPE "LeadAssignmentSource" AS ENUM ('USER', 'SYSTEM');
CREATE TYPE "ConversationStatus" AS ENUM ('OPEN', 'PENDING', 'CLOSED');
CREATE TYPE "ConversationChannel" AS ENUM ('WHATSAPP', 'FACEBOOK_LEAD', 'INSTAGRAM_LEAD');
CREATE TYPE "MessageDirection" AS ENUM ('INBOUND', 'OUTBOUND');
CREATE TYPE "MessageType" AS ENUM ('TEXT', 'IMAGE', 'DOCUMENT', 'AUDIO', 'VIDEO', 'LOCATION', 'INTERACTIVE', 'TEMPLATE', 'FORM_SUBMISSION', 'OTHER');
CREATE TYPE "MessageStatus" AS ENUM ('RECEIVED', 'PENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED');
CREATE TYPE "InboundEventSource" AS ENUM ('META', 'SUKAM', 'DEV_TEST');
CREATE TYPE "InboundEventStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'KNOWN_CONTACT', 'IGNORED', 'UNROUTED', 'BRANCH_INACTIVE', 'FAILED');

-- New value is only added here, not used, so this is allowed inside the transaction.
ALTER TYPE "IntegrationProvider" ADD VALUE 'META_LEAD_ADS';

-- ---------------------------------------------------------------------------
-- Integration endpoints: optional phone (Lead Ads use Form ID) + health fields
-- ---------------------------------------------------------------------------
ALTER TABLE "BranchIntegrationEndpoint"
  ALTER COLUMN "phoneNumber" DROP NOT NULL,
  ADD COLUMN "lastEventAt" TIMESTAMP(3),
  ADD COLUMN "lastError" TEXT,
  ADD COLUMN "lastErrorAt" TIMESTAMP(3),
  ADD COLUMN "lastSyncAt" TIMESTAMP(3);

-- ---------------------------------------------------------------------------
-- Lead assignments: SYSTEM assignments have no human "assigned by"
-- ---------------------------------------------------------------------------
ALTER TABLE "LeadAssignment"
  ADD COLUMN "source" "LeadAssignmentSource" NOT NULL DEFAULT 'USER',
  ALTER COLUMN "assignedById" DROP NOT NULL;

-- A person-made (USER) assignment must always record who made it.
ALTER TABLE "LeadAssignment" ADD CONSTRAINT "LeadAssignment_assignedBy_required_for_user"
  CHECK ("source" = 'SYSTEM' OR "assignedById" IS NOT NULL);

-- Least-loaded telecaller lookup (assignments per person per day/week).
CREATE INDEX "LeadAssignment_assignedToId_type_assignedAt_idx" ON "LeadAssignment"("assignedToId", "type", "assignedAt");

-- ---------------------------------------------------------------------------
-- Replace the WhatsApp-only tables (empty, unused by code)
-- ---------------------------------------------------------------------------
DROP TABLE "WhatsAppMessage";
DROP TABLE "WhatsAppConversation";
DROP TYPE "WhatsAppConversationStatus";
DROP TYPE "WhatsAppMessageDirection";
DROP TYPE "WhatsAppMessageStatus";
DROP TYPE "WhatsAppMessageType";

CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "contactWaId" TEXT,
    "contactName" TEXT,
    "status" "ConversationStatus" NOT NULL DEFAULT 'OPEN',
    "lastInboundEndpointId" TEXT,
    "clientId" TEXT,
    "leadId" TEXT,
    "assignedDepartment" "DEPARTMENT",
    "assignedToId" TEXT,
    "assignedAt" TIMESTAMP(3),
    "slaDueAt" TIMESTAMP(3),
    "firstResponseAt" TIMESTAMP(3),
    "slaBreachedAt" TIMESTAMP(3),
    "lastMessageAt" TIMESTAMP(3),
    "lastInboundAt" TIMESTAMP(3),
    "lastOutboundAt" TIMESTAMP(3),
    "lastMessagePreview" TEXT,
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "branchId" TEXT NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ConversationMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "channel" "ConversationChannel" NOT NULL,
    "endpointId" TEXT,
    "externalMessageId" TEXT,
    "direction" "MessageDirection" NOT NULL,
    "type" "MessageType" NOT NULL,
    "status" "MessageStatus" NOT NULL DEFAULT 'PENDING',
    "body" TEXT,
    "details" JSONB,
    "providerMediaId" TEXT,
    "storageKey" TEXT,
    "fileName" TEXT,
    "mimeType" TEXT,
    "templateName" TEXT,
    "providerCampaignName" TEXT,
    "entityType" TEXT,
    "entityId" TEXT,
    "idempotencyKey" TEXT,
    "sentById" TEXT,
    "messageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationMessage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Conversation_branchId_contactPhone_key" ON "Conversation"("branchId", "contactPhone");
CREATE INDEX "Conversation_branchId_lastMessageAt_idx" ON "Conversation"("branchId", "lastMessageAt");
CREATE INDEX "Conversation_status_lastMessageAt_idx" ON "Conversation"("status", "lastMessageAt");
CREATE INDEX "Conversation_assignedToId_status_idx" ON "Conversation"("assignedToId", "status");
CREATE INDEX "Conversation_assignedDepartment_status_idx" ON "Conversation"("assignedDepartment", "status");
CREATE INDEX "Conversation_clientId_idx" ON "Conversation"("clientId");
CREATE INDEX "Conversation_leadId_idx" ON "Conversation"("leadId");
CREATE INDEX "Conversation_slaDueAt_idx" ON "Conversation"("slaDueAt");

CREATE UNIQUE INDEX "ConversationMessage_channel_externalMessageId_key" ON "ConversationMessage"("channel", "externalMessageId");
CREATE UNIQUE INDEX "ConversationMessage_idempotencyKey_key" ON "ConversationMessage"("idempotencyKey");
CREATE INDEX "ConversationMessage_conversationId_messageAt_idx" ON "ConversationMessage"("conversationId", "messageAt");
CREATE INDEX "ConversationMessage_conversationId_direction_idx" ON "ConversationMessage"("conversationId", "direction");
CREATE INDEX "ConversationMessage_status_idx" ON "ConversationMessage"("status");
CREATE INDEX "ConversationMessage_sentById_idx" ON "ConversationMessage"("sentById");
CREATE INDEX "ConversationMessage_entityType_entityId_idx" ON "ConversationMessage"("entityType", "entityId");

ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_lastInboundEndpointId_fkey"
  FOREIGN KEY ("lastInboundEndpointId") REFERENCES "BranchIntegrationEndpoint"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_clientId_fkey"
  FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_leadId_fkey"
  FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_assignedToId_fkey"
  FOREIGN KEY ("assignedToId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_closedById_fkey"
  FOREIGN KEY ("closedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_conversationId_fkey"
  FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_endpointId_fkey"
  FOREIGN KEY ("endpointId") REFERENCES "BranchIntegrationEndpoint"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_sentById_fkey"
  FOREIGN KEY ("sentById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Inbound webhook events (technical log; payload purged after 90 days)
-- ---------------------------------------------------------------------------
CREATE TABLE "InboundEvent" (
    "id" TEXT NOT NULL,
    "source" "InboundEventSource" NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "provider" "IntegrationProvider",
    "endpointId" TEXT,
    "branchId" TEXT,
    "payload" JSONB,
    "payloadPurgedAt" TIMESTAMP(3),
    "status" "InboundEventStatus" NOT NULL DEFAULT 'RECEIVED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3),
    "lastError" TEXT,
    "leadId" TEXT,
    "messageId" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "InboundEvent_pkey" PRIMARY KEY ("id")
);

-- Same event delivered twice (provider retry) -> rejected by this index -> no-op.
CREATE UNIQUE INDEX "InboundEvent_source_dedupeKey_key" ON "InboundEvent"("source", "dedupeKey");
CREATE INDEX "InboundEvent_status_nextAttemptAt_idx" ON "InboundEvent"("status", "nextAttemptAt");
CREATE INDEX "InboundEvent_source_subjectId_idx" ON "InboundEvent"("source", "subjectId");
CREATE INDEX "InboundEvent_receivedAt_idx" ON "InboundEvent"("receivedAt");
CREATE INDEX "InboundEvent_endpointId_receivedAt_idx" ON "InboundEvent"("endpointId", "receivedAt");

ALTER TABLE "InboundEvent" ADD CONSTRAINT "InboundEvent_endpointId_fkey"
  FOREIGN KEY ("endpointId") REFERENCES "BranchIntegrationEndpoint"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InboundEvent" ADD CONSTRAINT "InboundEvent_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InboundEvent" ADD CONSTRAINT "InboundEvent_leadId_fkey"
  FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InboundEvent" ADD CONSTRAINT "InboundEvent_messageId_fkey"
  FOREIGN KEY ("messageId") REFERENCES "ConversationMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Where an automatically created lead came from (one row per lead)
-- ---------------------------------------------------------------------------
CREATE TABLE "LeadSourceRef" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "provider" "IntegrationProvider" NOT NULL,
    "endpointId" TEXT,
    "subjectId" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadSourceRef_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LeadSourceRef_leadId_key" ON "LeadSourceRef"("leadId");
CREATE INDEX "LeadSourceRef_provider_subjectId_idx" ON "LeadSourceRef"("provider", "subjectId");
CREATE INDEX "LeadSourceRef_endpointId_idx" ON "LeadSourceRef"("endpointId");

ALTER TABLE "LeadSourceRef" ADD CONSTRAINT "LeadSourceRef_leadId_fkey"
  FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeadSourceRef" ADD CONSTRAINT "LeadSourceRef_endpointId_fkey"
  FOREIGN KEY ("endpointId") REFERENCES "BranchIntegrationEndpoint"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
