-- service_role privileges are explicit (20270101500000_service_role_explicit_grants.sql).
-- Hosted projects give service_role nothing on new public tables; local and CI
-- now match, so a table created without its GRANT fails here instead of
-- failing in production for the Edge Functions, the webhooks and the crons.
BEGIN;
SELECT plan(3);

SELECT is_empty($$
  SELECT defaclobjtype FROM pg_default_acl
  WHERE defaclrole = 'postgres'::regrole AND defaclnamespace = 'public'::regnamespace
    AND 'service_role' IN (SELECT (aclexplode(defaclacl)).grantee::regrole::text)
$$, 'postgres default privileges in public grant nothing to service_role');

SELECT is_empty($$
  SELECT c.relname::text FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
    AND NOT (has_table_privilege('service_role', c.oid, 'SELECT')
      AND has_table_privilege('service_role', c.oid, 'INSERT')
      AND has_table_privilege('service_role', c.oid, 'UPDATE')
      AND has_table_privilege('service_role', c.oid, 'DELETE'))
$$, 'every public table grants service_role SELECT, INSERT, UPDATE and DELETE');

SELECT is_empty($$
  SELECT s.sequencename::text FROM pg_sequences s
  WHERE s.schemaname = 'public'
    AND CASE WHEN s.schemaname = 'public'
      THEN NOT has_sequence_privilege('service_role', format('public.%I', s.sequencename), 'USAGE') END
$$, 'every public sequence grants service_role USAGE');

SELECT * FROM finish();
ROLLBACK;
