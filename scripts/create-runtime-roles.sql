-- Operator step, after the migrations. Passwords come from the environment:
--   psql "$ADMIN_DATABASE_URL" -v app_password="$APP_DB_PASSWORD" -v worker_password="$WORKER_DB_PASSWORD" -f scripts/create-runtime-roles.sql
\set ON_ERROR_STOP on
CREATE ROLE tender360_web LOGIN PASSWORD :'app_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE IN ROLE tender360_app;
CREATE ROLE tender360_jobs LOGIN PASSWORD :'worker_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE IN ROLE tender360_worker;
