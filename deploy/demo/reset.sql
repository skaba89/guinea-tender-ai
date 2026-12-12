-- Removes the fictitious company, everything it owns and the accounts created from its
-- invitations. Keeps the three demonstration accounts (so that their authenticators stay
-- valid) and the collected notices. Refuses any other company or account.
\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE guest ON COMMIT DROP AS
  SELECT "id", "email" FROM "User" WHERE "email" NOT LIKE '%@demonstration.invalid';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Company" WHERE "legalName" NOT LIKE '%(fictive)')
     OR EXISTS (SELECT 1 FROM guest WHERE "email" NOT IN (SELECT "email" FROM "CompanyInvitation" WHERE "acceptedAt" IS NOT NULL)) THEN
    RAISE EXCEPTION 'this database holds something else than the demonstration; nothing was changed';
  END IF;
END $$;
-- An invoice with a transaction cannot be removed by the cascade.
DELETE FROM "PaymentTransaction";
DELETE FROM "PaymentEvent";
DELETE FROM "Company";
DELETE FROM "User" WHERE "id" IN (SELECT "id" FROM guest);
DELETE FROM "AuthSession";
DELETE FROM "LoginAttempt";
COMMIT;
