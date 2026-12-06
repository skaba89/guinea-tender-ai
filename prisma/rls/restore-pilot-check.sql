\set ON_ERROR_STOP on
DO $$ BEGIN
 IF (SELECT count(*) FROM "Company") <> 2 THEN RAISE EXCEPTION 'company count mismatch'; END IF;
 IF (SELECT count(*) FROM "KnowledgeContent") <> 2 THEN RAISE EXCEPTION 'knowledge count mismatch'; END IF;
 IF (SELECT count(*) FROM "BidDraft") <> 2 THEN RAISE EXCEPTION 'bid count mismatch'; END IF;
 IF (SELECT count(*) FROM pg_class WHERE relname IN ('KnowledgeContent','BidDraft') AND relrowsecurity AND relforcerowsecurity) <> 2 THEN RAISE EXCEPTION 'RLS missing'; END IF;
END $$;
SET ROLE tender360_app;
DO $$ BEGIN
 IF (SELECT count(*) FROM "BidDraft") <> 0 OR (SELECT count(*) FROM "KnowledgeContent") <> 0 THEN RAISE EXCEPTION 'unscoped restore leak'; END IF;
END $$;
BEGIN;
SELECT set_config('app.company_id','rls-a',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM "BidDraft") <> 1 OR (SELECT count(*) FROM "KnowledgeContent") <> 1 THEN RAISE EXCEPTION 'restored scope mismatch'; END IF;
END $$;
COMMIT;
RESET ROLE;
