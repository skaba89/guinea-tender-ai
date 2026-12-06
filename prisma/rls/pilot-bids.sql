GRANT SELECT, INSERT, UPDATE, DELETE ON "BidDraft" TO tender360_app;
ALTER TABLE "BidDraft" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BidDraft" FORCE ROW LEVEL SECURITY;
CREATE POLICY bid_company_scope ON "BidDraft" TO tender360_app
 USING ("companyId" = nullif(current_setting('app.company_id', true), ''))
 WITH CHECK ("companyId" = nullif(current_setting('app.company_id', true), ''));
