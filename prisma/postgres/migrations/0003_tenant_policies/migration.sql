-- Row-level security for the runtime.
--
--   tender360_app     web server. Sees a company's rows only inside a transaction
--                     that set app.company_id (src/lib/tenant-scope.ts).
--   tender360_worker  background jobs that run across companies: collection,
--                     document rendering, notifications, payment matching.
--
-- Both are NOLOGIN groups. The operator creates one login role per process and
-- grants it the group; neither may own the tables or have BYPASSRLS.
-- The migration role (table owner) is used for migrations and backups only.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tender360_app') THEN CREATE ROLE tender360_app NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tender360_worker') THEN CREATE ROLE tender360_worker NOLOGIN; END IF;
END $$;

CREATE FUNCTION tender360_company() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.company_id', true), '') $$;
CREATE FUNCTION tender360_user() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;

GRANT USAGE ON SCHEMA public TO tender360_app, tender360_worker;

-- 1. Company-owned tables with full access inside the scope.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY[
    'KnowledgeContent','BidDraft','OpportunityMark','DaoAnalysis','BidSection','BidTask','BidComment',
    'VaultDocument','TaxRule','FinancialTemplate','FinancialOffer','DocumentJob',
    'NotificationPreference','CompanyInvitation'
  ] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO tender360_app', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY company_scope ON %I TO tender360_app USING ("companyId" = tender360_company()) WITH CHECK ("companyId" = tender360_company())', t);
  END LOOP;

  -- 2. Company-owned history: the web server adds and reads, and never rewrites.
  FOREACH t IN ARRAY ARRAY[
    'AuditEvent','BidSectionVersion','VaultDocumentVersion','FinancialOfferVersion',
    'Notification','Invoice','PaymentTransaction'
  ] LOOP
    EXECUTE format('GRANT SELECT, INSERT ON %I TO tender360_app', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY company_read ON %I FOR SELECT TO tender360_app USING ("companyId" = tender360_company())', t);
    EXECUTE format('CREATE POLICY company_append ON %I FOR INSERT TO tender360_app WITH CHECK ("companyId" = tender360_company())', t);
  END LOOP;

  -- 3. Decided by the worker or by an operator: read-only for the web server.
  -- A subscription can therefore not be activated from an HTTP request.
  FOREACH t IN ARRAY ARRAY['CompanySubscription','NotificationAttempt'] LOOP
    EXECUTE format('GRANT SELECT ON %I TO tender360_app', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY company_read ON %I FOR SELECT TO tender360_app USING ("companyId" = tender360_company())', t);
  END LOOP;
END $$;

-- Quota counters: reserved by the web server, never deleted by it.
GRANT SELECT, INSERT, UPDATE ON "CompanyUsage" TO tender360_app;
ALTER TABLE "CompanyUsage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CompanyUsage" FORCE ROW LEVEL SECURITY;
CREATE POLICY company_scope ON "CompanyUsage" TO tender360_app USING ("companyId" = tender360_company()) WITH CHECK ("companyId" = tender360_company());

-- An invitee is not a member yet: the digest of the token they hold opens one row.
CREATE POLICY invitation_by_token ON "CompanyInvitation" FOR SELECT TO tender360_app
  USING ("tokenDigest" = nullif(current_setting('app.invitation_digest', true), ''));

-- Company and memberships: a user also sees their own, to list their companies.
GRANT SELECT, INSERT, UPDATE ON "Company" TO tender360_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "CompanyMembership" TO tender360_app;
ALTER TABLE "Company" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Company" FORCE ROW LEVEL SECURITY;
ALTER TABLE "CompanyMembership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CompanyMembership" FORCE ROW LEVEL SECURITY;
CREATE POLICY membership_read ON "CompanyMembership" FOR SELECT TO tender360_app USING ("companyId" = tender360_company() OR "userId" = tender360_user());
CREATE POLICY membership_insert ON "CompanyMembership" FOR INSERT TO tender360_app WITH CHECK ("companyId" = tender360_company());
CREATE POLICY membership_update ON "CompanyMembership" FOR UPDATE TO tender360_app USING ("companyId" = tender360_company()) WITH CHECK ("companyId" = tender360_company());
CREATE POLICY membership_delete ON "CompanyMembership" FOR DELETE TO tender360_app USING ("companyId" = tender360_company());
CREATE POLICY company_read ON "Company" FOR SELECT TO tender360_app USING ("id" = tender360_company() OR EXISTS (SELECT 1 FROM "CompanyMembership" m WHERE m."companyId" = "Company"."id" AND m."userId" = tender360_user()));
CREATE POLICY company_insert ON "Company" FOR INSERT TO tender360_app WITH CHECK ("id" = tender360_company());
CREATE POLICY company_update ON "Company" FOR UPDATE TO tender360_app USING ("id" = tender360_company()) WITH CHECK ("id" = tender360_company());

-- A provider callback has no company: the web server may only drop a verified,
-- unmatched event in the queue. The worker finds the invoice.
GRANT SELECT, INSERT ON "PaymentEvent" TO tender360_app;
ALTER TABLE "PaymentEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PaymentEvent" FORCE ROW LEVEL SECURITY;
CREATE POLICY payment_event_read ON "PaymentEvent" FOR SELECT TO tender360_app USING ("companyId" IS NULL OR "companyId" = tender360_company());
CREATE POLICY payment_event_receive ON "PaymentEvent" FOR INSERT TO tender360_app WITH CHECK ("companyId" IS NULL AND "outcome" = 'received' AND "processedAt" IS NULL);

-- Identity tables hold no company data and are read before any scope exists.
GRANT SELECT, INSERT, UPDATE ON "User", "AuthSession", "MfaFactor", "PasswordCredential", "LoginAttempt" TO tender360_app;
GRANT DELETE ON "LoginAttempt" TO tender360_app;
-- Public notices and legacy demonstration tables: read only.
GRANT SELECT ON "TenderObservationVersion", "CollectionRun", "PublisherSnapshot", "Tender", "TenderCategory", "MonitoringSource", "Alert" TO tender360_app;

-- 4. Worker: an explicit list of tables, all companies.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY[
    'Company','CompanyMembership','BidDraft','BidTask','BidSection','DaoAnalysis','VaultDocument','VaultDocumentVersion',
    'NotificationPreference','OpportunityMark'
  ] LOOP
    EXECUTE format('GRANT SELECT ON %I TO tender360_worker', t);
    EXECUTE format('CREATE POLICY worker_read ON %I FOR SELECT TO tender360_worker USING (true)', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY[
    'DocumentJob','Notification','NotificationAttempt','Invoice','PaymentTransaction','PaymentEvent','CompanySubscription'
  ] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO tender360_worker', t);
    EXECUTE format('CREATE POLICY worker_write ON %I TO tender360_worker USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;
GRANT INSERT, SELECT ON "AuditEvent" TO tender360_worker;
CREATE POLICY worker_append ON "AuditEvent" FOR INSERT TO tender360_worker WITH CHECK (true);
CREATE POLICY worker_read ON "AuditEvent" FOR SELECT TO tender360_worker USING (true);
GRANT SELECT ON "User" TO tender360_worker;
GRANT SELECT, INSERT, UPDATE ON "TenderObservationVersion", "CollectionRun", "PublisherSnapshot" TO tender360_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON "CollectionLease" TO tender360_worker;
