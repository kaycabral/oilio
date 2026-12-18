-- service_role privileges are explicit (20270101500000_service_role_explicit_grants.sql).
-- Hosted projects give service_role nothing on new public tables; local and CI
-- now match. Every public table is either granted to service_role in its
-- migration or listed here as deliberately closed to it. A new table that is
-- neither fails, so code reading it as service_role cannot ship unnoticed.
BEGIN;
SELECT plan(4);

SELECT is_empty($$
  SELECT defaclobjtype FROM pg_default_acl
  WHERE defaclrole = 'postgres'::regrole AND defaclnamespace = 'public'::regnamespace
    AND 'service_role' IN (SELECT (aclexplode(defaclacl)).grantee::regrole::text)
$$, 'postgres default privileges in public grant nothing to service_role');

SELECT is_empty($$
  SELECT c.relname::text FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
    AND NOT has_table_privilege('service_role', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
    AND c.relname NOT IN (
      'data_imports', 'difal_state_rates', 'fiscal_number_voids', 'fiscal_recipients',
      'free_quotas', 'ibge_cities', 'import_links', 'member_service_commissions',
      'nfe_events', 'nfse_documents', 'org_difal_rates', 'org_roles',
      'self_booking_blocked', 'unit_billing_holds', 'unit_nfe_settings', 'unit_nfse_settings'
    )
$$, 'every public table grants service_role explicitly or is listed as closed to it');

SELECT ok(
  has_table_privilege('service_role', 'public.unit_billing', 'SELECT')
  AND has_table_privilege('service_role', 'public.unit_billing', 'INSERT')
  AND has_table_privilege('service_role', 'public.unit_billing', 'UPDATE')
  AND NOT has_table_privilege('service_role', 'public.unit_billing', 'DELETE'),
  'the Stripe webhook can read and upsert unit_billing, and nothing more');

SELECT ok(
  has_table_privilege('service_role', 'public.unit_nfce_settings', 'SELECT')
  AND has_table_privilege('service_role', 'public.fiscal_documents', 'SELECT')
  AND has_table_privilege('service_role', 'public.nfe_documents', 'SELECT'),
  'the fiscal Edge Functions read their tables');

SELECT * FROM finish();
ROLLBACK;
