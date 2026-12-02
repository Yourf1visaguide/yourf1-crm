-- WhatsApp identity + outbound support:
--   * Client: phone optional (WhatsApp username-only contacts), WhatsApp number / user id / username
--   * Conversation: one per client (was per branch + phone), phone optional, username fields
--   * ConversationMessage: Meta failure code
BEGIN;

-- Safety: every conversation must belong to exactly one client before clientId becomes
-- required and unique. Intake always sets it; stop instead of guessing if that is not true.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Conversation" WHERE "clientId" IS NULL) THEN
    RAISE EXCEPTION 'Conversation rows without clientId exist; link them to a client first.';
  END IF;
  IF EXISTS (SELECT "clientId" FROM "Conversation" GROUP BY "clientId" HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'A client has more than one conversation; merge them first.';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Client: optional phone + WhatsApp identity
-- ---------------------------------------------------------------------------
ALTER TABLE "Client"
  ALTER COLUMN "phone" DROP NOT NULL,
  ALTER COLUMN "normalizedPhone" DROP NOT NULL,
  ADD COLUMN "whatsappPhone" TEXT,
  ADD COLUMN "whatsappUserId" TEXT,
  ADD COLUMN "whatsappUsername" TEXT;

-- NULLs are distinct, so contacts without these values never collide.
CREATE UNIQUE INDEX "Client_branchId_whatsappPhone_key" ON "Client"("branchId", "whatsappPhone");
CREATE UNIQUE INDEX "Client_branchId_whatsappUserId_key" ON "Client"("branchId", "whatsappUserId");

-- Backfill: clients that already messaged on WhatsApp (from earlier tests) get their WhatsApp number.
UPDATE "Client" c
SET "whatsappPhone" = conv."contactPhone"
FROM "Conversation" conv
WHERE conv."clientId" = c.id
  AND conv."contactWaId" IS NOT NULL
  AND conv."contactPhone" IS NOT NULL
  AND c."whatsappPhone" IS NULL;

-- ---------------------------------------------------------------------------
-- Conversation: one per client; phone optional; username fields
-- ---------------------------------------------------------------------------
ALTER TABLE "Conversation" DROP CONSTRAINT "Conversation_clientId_fkey";
DROP INDEX "Conversation_branchId_contactPhone_key";
DROP INDEX "Conversation_clientId_idx";

ALTER TABLE "Conversation"
  ALTER COLUMN "contactPhone" DROP NOT NULL,
  ALTER COLUMN "clientId" SET NOT NULL,
  ADD COLUMN "contactWaUserId" TEXT,
  ADD COLUMN "contactUsername" TEXT;

CREATE UNIQUE INDEX "Conversation_clientId_key" ON "Conversation"("clientId");

-- A client with a conversation cannot be deleted by accident (was SET NULL).
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_clientId_fkey"
  FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- ConversationMessage: Meta error code for failed sends
-- ---------------------------------------------------------------------------
ALTER TABLE "ConversationMessage" ADD COLUMN "failureCode" INTEGER;

COMMIT;
