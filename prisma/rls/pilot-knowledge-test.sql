\set ON_ERROR_STOP on
INSERT INTO "Company" ("id","legalName","country","profileJson","updatedAt") VALUES ('rls-a','A','GN','{}',now()),('rls-b','B','GN','{}',now());
INSERT INTO "KnowledgeContent" ("id","companyId","title","text","approved","updatedAt") VALUES ('rls-ka','rls-a','A','A',true,now()),('rls-kb','rls-b','B','B',true,now());
SET ROLE tender360_app;
DO $$ BEGIN IF (SELECT count(*) FROM "KnowledgeContent") <> 0 THEN RAISE EXCEPTION 'missing scope leak'; END IF; END $$;
BEGIN;
SELECT set_config('app.company_id','rls-a',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM "KnowledgeContent") <> 1 THEN RAISE EXCEPTION 'company scope failure'; END IF;
 IF EXISTS(SELECT 1 FROM "KnowledgeContent" WHERE "companyId"='rls-b') THEN RAISE EXCEPTION 'foreign company leak'; END IF;
 BEGIN
 INSERT INTO "KnowledgeContent" ("id","companyId","title","text","approved","updatedAt") VALUES ('rls-illegal','rls-b','X','X',false,now());
 RAISE EXCEPTION 'foreign write succeeded';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
COMMIT;
DO $$ BEGIN IF (SELECT count(*) FROM "KnowledgeContent") <> 0 THEN RAISE EXCEPTION 'transaction scope leak'; END IF; END $$;
RESET ROLE;
