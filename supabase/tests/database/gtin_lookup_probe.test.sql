-- GTIN probe (20270101990000_gtin_lookup_probe.sql): only the database owner
-- runs it, it refuses malformed input, and it stays idle without the functions
-- URL in Vault.
BEGIN;
SELECT plan(6);

SELECT ok(NOT has_function_privilege('anon', 'private.probe_gtin_lookup(text, text[])', 'EXECUTE'),
  'anon cannot run the probe');
SELECT ok(NOT has_function_privilege('authenticated', 'private.probe_gtin_lookup(text, text[])', 'EXECUTE'),
  'a signed-in user cannot run the probe');
SELECT ok(NOT has_function_privilege('service_role', 'private.probe_gtin_lookup(text, text[])', 'EXECUTE'),
  'the service role cannot run the probe');
SELECT throws_ok($$SELECT private.probe_gtin_lookup('org', ARRAY[]::text[])$$, '22023', NULL,
  'an empty list is refused');
SELECT throws_ok($$SELECT private.probe_gtin_lookup('org', ARRAY['78910abc'])$$, '22023', NULL,
  'a malformed GTIN is refused');

DELETE FROM vault.secrets WHERE name = 'oilio_functions_url';
SELECT is(private.probe_gtin_lookup('org', ARRAY['7891000100103']), NULL,
  'without the functions URL nothing is called');

SELECT * FROM finish();
ROLLBACK;
