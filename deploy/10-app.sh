#!/bin/sh
# Runs only when the official PostgreSQL entrypoint initializes a new volume.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv app_password TD_DB_PASSWORD
CREATE EXTENSION IF NOT EXISTS vector;
CREATE ROLE tastedna_app LOGIN PASSWORD :'app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
GRANT USAGE, CREATE ON SCHEMA public TO tastedna_app;
SQL
