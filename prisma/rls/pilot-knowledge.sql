-- Disposable qualification only. Runtime migration requires a complete role model.
CREATE ROLE tender360_app NOLOGIN;
GRANT USAGE ON SCHEMA public TO tender360_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "KnowledgeContent" TO tender360_app;
ALTER TABLE "KnowledgeContent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "KnowledgeContent" FORCE ROW LEVEL SECURITY;
CREATE POLICY knowledge_company_scope ON "KnowledgeContent"
 TO tender360_app
 USING ("companyId" = nullif(current_setting('app.company_id', true), ''))
 WITH CHECK ("companyId" = nullif(current_setting('app.company_id', true), ''));
