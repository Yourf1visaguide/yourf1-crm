-- Notifications: per-user rows get category, sidebar section, branch, link, context, deadline,
-- archive state and a de-duplication key; NotificationRule stores admin overrides of who
-- receives each event (defaults live in lib/notifications/catalogue.ts).
BEGIN;

CREATE TYPE "NotificationCategory" AS ENUM ('LEADS', 'APPLICATIONS', 'FINANCE', 'TASKS', 'SYSTEM');

ALTER TABLE "Notification"
  ADD COLUMN "category" "NotificationCategory" NOT NULL DEFAULT 'SYSTEM',
  ADD COLUMN "section" TEXT,
  ADD COLUMN "context" JSONB,
  ADD COLUMN "link" TEXT,
  ADD COLUMN "dueAt" TIMESTAMP(3),
  ADD COLUMN "branchId" TEXT,
  ADD COLUMN "dedupeKey" TEXT,
  ADD COLUMN "archivedAt" TIMESTAMP(3);

-- Inbox queries: my notifications, not archived, unread first by date.
CREATE INDEX "Notification_userId_archivedAt_readAt_createdAt_idx" ON "Notification"("userId", "archivedAt", "readAt", "createdAt");
-- Sidebar badges: my unread per section.
CREATE INDEX "Notification_userId_section_readAt_idx" ON "Notification"("userId", "section", "readAt");
-- One open notification per user for a repeating problem (NULLs never collide).
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");

ALTER TABLE "Notification" ADD CONSTRAINT "Notification_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "NotificationRule" (
    "eventType" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "priority" "NotificationPriority" NOT NULL DEFAULT 'NORMAL',
    "category" "NotificationCategory" NOT NULL,
    "recipientRoles" "ROLES"[] DEFAULT ARRAY[]::"ROLES"[],
    "includeAssignee" BOOLEAN NOT NULL DEFAULT false,
    "includeAdmins" BOOLEAN NOT NULL DEFAULT true,
    "surfaces" "NotificationSurface"[] DEFAULT ARRAY['BELL', 'SIDEBAR']::"NotificationSurface"[],
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "NotificationRule_pkey" PRIMARY KEY ("eventType")
);

ALTER TABLE "NotificationRule" ADD CONSTRAINT "NotificationRule_updatedById_fkey"
  FOREIGN KEY ("updatedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
