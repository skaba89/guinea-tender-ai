-- Removes the fictitious company and everything it owns. Keeps its accounts (so that the
-- authenticators stay valid) and the collected notices. Refuses any other company.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Company" WHERE "legalName" NOT LIKE '%(fictive)')
     OR EXISTS (SELECT 1 FROM "User" WHERE "email" NOT LIKE '%@demonstration.invalid') THEN
    RAISE EXCEPTION 'this database holds something else than the demonstration; nothing was changed';
  END IF;
END $$;
-- An invoice with a transaction cannot be removed by the cascade.
DELETE FROM "PaymentTransaction";
DELETE FROM "PaymentEvent";
DELETE FROM "Company";
DELETE FROM "AuthSession";
DELETE FROM "LoginAttempt";
COMMIT;
