BEGIN;
SELECT plan(4);


SELECT is(private.fiscal_environment(), 'homologation', 'defaults to homologation');

SELECT throws_ok($$INSERT INTO private.fiscal_config (singleton) VALUES (false)$$,
  '23514', NULL, 'there is a single fiscal config row');

UPDATE private.fiscal_config SET environment = 'production';
SELECT is(private.fiscal_environment(), 'production', 'reads the deployment environment');

SELECT has_trigger('public', 'unit_nfe_settings', 'pin_fiscal_environment',
  'settings rows are pinned to the deployment environment');

SELECT * FROM finish();
ROLLBACK;
