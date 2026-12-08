BEGIN;

CREATE FUNCTION sync_employee_status_to_login() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  enable_login boolean := NEW."employmentStatus" = 'ACTIVE';
BEGIN
  UPDATE "user"
     SET "isActive" = enable_login, "updatedAt" = CURRENT_TIMESTAMP
   WHERE id = NEW."userId" AND "isActive" IS DISTINCT FROM enable_login;

  IF FOUND OR NOT enable_login OR OLD."employmentStatus" IS DISTINCT FROM NEW."employmentStatus" THEN
    DELETE FROM "session" WHERE "userId" = NEW."userId";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sync_employee_login_after_status_save
AFTER UPDATE OF "employmentStatus" ON "Employee"
FOR EACH ROW EXECUTE FUNCTION sync_employee_status_to_login();

COMMIT;
