BEGIN;
SELECT plan(7);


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

SELECT has_trigger('public', 'unit_nfe_settings', 'pin_fiscal_environment',
  'settings rows are pinned to the deployment environment');

SELECT * FROM finish();
ROLLBACK;
