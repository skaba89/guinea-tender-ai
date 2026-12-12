-- Operator step, after the migrations. Passwords come from the environment:
--   psql "$ADMIN_DATABASE_URL" -v app_password="$APP_DB_PASSWORD" -v worker_password="$WORKER_DB_PASSWORD" -f scripts/create-runtime-roles.sql
-- Running it again resets the two passwords and restores the expected attributes.
\set ON_ERROR_STOP on
SELECT 'CREATE ROLE tender360_web' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tender360_web') \gexec
SELECT 'CREATE ROLE tender360_jobs' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tender360_jobs') \gexec
ALTER ROLE tender360_web LOGIN PASSWORD :'app_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
ALTER ROLE tender360_jobs LOGIN PASSWORD :'worker_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT tender360_app TO tender360_web;
GRANT tender360_worker TO tender360_jobs;
