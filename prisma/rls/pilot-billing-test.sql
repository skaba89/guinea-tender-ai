\set ON_ERROR_STOP on
INSERT INTO "CompanySubscription" ("companyId","plan","status","validUntil","updatedAt") VALUES ('rls-a','starter','active',now()+interval '30 days',now()),('rls-b','business','active',now()+interval '30 days',now());
INSERT INTO "CompanyUsage" ("companyId","month","feature","count") VALUES ('rls-a','2026-12','monthlyExports',1),('rls-b','2026-12','monthlyExports',2);
SET ROLE tender360_app;
DO $$ BEGIN IF (SELECT count(*) FROM "CompanySubscription")<>0 OR (SELECT count(*) FROM "CompanyUsage")<>0 THEN RAISE EXCEPTION 'unscoped billing leak'; END IF; END $$;
BEGIN;
SELECT set_config('app.company_id','rls-a',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM "CompanySubscription")<>1 OR (SELECT count(*) FROM "CompanyUsage")<>1 OR (SELECT count(*) FROM "CompanyUsage" WHERE "companyId"='rls-b')<>0 THEN RAISE EXCEPTION 'billing isolation failed'; END IF;
 BEGIN UPDATE "CompanyUsage" SET count=0; RAISE EXCEPTION 'unexpected write privilege'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
COMMIT;
DO $$ BEGIN IF (SELECT count(*) FROM "CompanyUsage")<>0 THEN RAISE EXCEPTION 'scope retained'; END IF; END $$;
RESET ROLE;
