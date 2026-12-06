GRANT SELECT ON "CompanySubscription", "CompanyUsage" TO tender360_app;
ALTER TABLE "CompanySubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CompanySubscription" FORCE ROW LEVEL SECURITY;
ALTER TABLE "CompanyUsage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CompanyUsage" FORCE ROW LEVEL SECURITY;
CREATE POLICY subscription_read_scope ON "CompanySubscription" FOR SELECT TO tender360_app USING ("companyId" = nullif(current_setting('app.company_id',true),''));
CREATE POLICY usage_read_scope ON "CompanyUsage" FOR SELECT TO tender360_app USING ("companyId" = nullif(current_setting('app.company_id',true),''));
