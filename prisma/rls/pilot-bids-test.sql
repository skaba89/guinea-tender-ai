\set ON_ERROR_STOP on
INSERT INTO "TenderObservationVersion" ("id","identity","fingerprint","sourceId","externalReference","provenance","payloadJson","fetchedAt") VALUES ('rls-obs','fixture','fixture','fixture','R1','demo','{}',now());
INSERT INTO "BidDraft" ("id","companyId","observationId","title","createdBy","updatedAt") VALUES ('rls-ba','rls-a','rls-obs','A','fixture',now()),('rls-bb','rls-b','rls-obs','B','fixture',now());
SET ROLE tender360_app;
DO $$ BEGIN IF (SELECT count(*) FROM "BidDraft") <> 0 THEN RAISE EXCEPTION 'missing scope leak'; END IF; END $$;
BEGIN;
SELECT set_config('app.company_id','rls-a',true);
DO $$ DECLARE affected integer; BEGIN
 IF (SELECT count(*) FROM "BidDraft") <> 1 THEN RAISE EXCEPTION 'scope failure'; END IF;
 UPDATE "BidDraft" SET "title"='changed' WHERE "id"='rls-bb';
 GET DIAGNOSTICS affected = ROW_COUNT;
 IF affected <> 0 THEN RAISE EXCEPTION 'foreign update'; END IF;
 DELETE FROM "BidDraft" WHERE "id"='rls-bb';
 GET DIAGNOSTICS affected = ROW_COUNT;
 IF affected <> 0 THEN RAISE EXCEPTION 'foreign delete'; END IF;
 BEGIN
 UPDATE "BidDraft" SET "companyId"='rls-b' WHERE "id"='rls-ba';
 RAISE EXCEPTION 'foreign transfer succeeded';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
COMMIT;
DO $$ BEGIN IF (SELECT count(*) FROM "BidDraft") <> 0 THEN RAISE EXCEPTION 'scope retained'; END IF; END $$;
RESET ROLE;
