BEGIN;
SELECT plan(12);


SELECT is(private.fiscal_environment(), 'homologation', 'defaults to homologation');

SELECT throws_ok($$INSERT INTO private.fiscal_config (singleton) VALUES (false)$$,
  '23514', NULL, 'there is a single fiscal config row');

UPDATE private.fiscal_config SET environment = 'production';
SELECT is(private.fiscal_environment(), 'production', 'reads the deployment environment');
SELECT is((SELECT updated_by FROM private.fiscal_config), session_user::text,
  'the switch records who made it');
SELECT ok((SELECT updated_at FROM private.fiscal_config) >= now() - interval '1 minute',
  'and when');

SET LOCAL ROLE authenticated;
SELECT throws_ok($$UPDATE private.fiscal_config SET environment = 'homologation'$$,
  '42501', NULL, 'signed-in users cannot switch the environment');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT is(public.fiscal_environment(), 'production',
  'the Edge Functions read the environment from the database');
RESET ROLE;
SELECT ok(NOT has_function_privilege('authenticated', 'public.fiscal_environment()', 'execute')
  AND NOT has_function_privilege('anon', 'public.fiscal_environment()', 'execute'),
  'only the service role reads it through the RPC');
SELECT ok(has_table_privilege('service_role', 'public.unit_nfce_settings', 'select'),
  'the service role reads the NFC-e settings');
SELECT ok(has_table_privilege('service_role', 'public.fiscal_documents', 'select'),
  'the service role reads the NFC-e documents');
SELECT ok(has_table_privilege('service_role', 'public.nfe_documents', 'select'),
  'the service role reads the NF-e documents');

SELECT has_trigger('public', 'unit_nfe_settings', 'pin_fiscal_environment',
  'settings rows are pinned to the deployment environment');

SELECT * FROM finish();
ROLLBACK;
