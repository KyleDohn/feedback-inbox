#!/bin/sh
# Runs once, when the db volume is first created.
set -e
for db in inbox inbox_dogfood inbox_test inbox_eval; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
SELECT 'CREATE DATABASE $db' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '$db')\gexec
\c $db
CREATE EXTENSION IF NOT EXISTS vector;
SQL
done
