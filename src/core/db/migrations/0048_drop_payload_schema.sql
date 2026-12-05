-- Drop a leftover CMS schema. Not in the Drizzle journal.
-- scripts/db-migrate.mts runs this after Core migrations.
-- Safe to re-run. Does not touch public.sf_* tables.
DROP SCHEMA IF EXISTS payload CASCADE;
