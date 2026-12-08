BEGIN;
-- Reconcile historical HR edits. Re-enabling a login requires a staff edit.
DELETE FROM "session" AS s
USING "user" AS u
WHERE s."userId" = u.id AND (
  NOT u."isActive" OR EXISTS (
    SELECT 1 FROM "Employee" e WHERE e."userId" = u.id AND e."employmentStatus" <> 'ACTIVE'
  )
);

UPDATE "user" AS u SET "isActive" = false
FROM "Employee" AS e
WHERE e."userId" = u.id AND e."employmentStatus" <> 'ACTIVE' AND u."isActive";
COMMIT;
