-- Fiscal reference data (20270131100000_fiscal_reference_data.sql): the NCM
-- sync applies a feed atomically and logs every change, holds a feed that
-- would remove too much, the daily check flags datasets past their review,
-- and only the service role writes.
BEGIN;
SELECT plan(19);

CREATE FUNCTION pg_temp.feed(n int, skip int DEFAULT 0, rename text DEFAULT NULL) RETURNS jsonb
LANGUAGE sql AS $$
  SELECT jsonb_agg(jsonb_build_object(
    'code', lpad(g::text, 8, '0'),
    'description', CASE WHEN g = 1 AND rename IS NOT NULL THEN rename ELSE 'Item ' || g END,
    'validFrom', '2022-04-01', 'validTo', NULL, 'act', 'Res Gecex 272/2021'))
  FROM generate_series(1 + skip, n) g
$$;

DELETE FROM public.fiscal_ncm_changes;
DELETE FROM public.fiscal_ncm_codes;
DELETE FROM public.fiscal_reference_events;
UPDATE public.fiscal_reference_datasets SET source_hash = NULL, last_verified_on = NULL, overdue_since = NULL
WHERE key = 'ncm';

SELECT ok((SELECT count(*) FROM public.fiscal_reference_datasets) >= 15, 'the inventory is seeded');
SELECT ok(
  (SELECT bool_and(source_url <> '' AND owner <> '' AND format <> '') FROM public.fiscal_reference_datasets),
  'every dataset names its source, format and owner');

SET LOCAL ROLE service_role;
SELECT is(public.sync_fiscal_ncm('Vigente em 01/01/2027', 'h1', pg_temp.feed(6000)) ->> 'status', 'applied',
  'a first feed is applied');
SELECT is((SELECT count(*)::int FROM public.fiscal_ncm_codes), 6000, 'every code is stored');
SELECT is((SELECT count(*)::int FROM public.fiscal_ncm_changes WHERE change = 'added'), 6000,
  'every new code is logged');
SELECT is((SELECT last_verified_on FROM public.fiscal_reference_datasets WHERE key = 'ncm'), current_date,
  'a sync verifies the dataset');

SELECT is(public.sync_fiscal_ncm('Vigente em 01/01/2027', 'h1', pg_temp.feed(6000)) ->> 'status', 'unchanged',
  'the same feed changes nothing');

SELECT is(public.sync_fiscal_ncm('Vigente em 02/01/2027', 'h2', pg_temp.feed(6001, 2, 'Novo nome')) ->> 'status',
  'applied', 'a feed with removals, additions and renames is applied');
SELECT is((SELECT valid_to FROM public.fiscal_ncm_codes WHERE code = '00000001'), current_date - 1,
  'a removed code is closed, not deleted');
SELECT is(
  (SELECT string_agg(change || ':' || code, ',' ORDER BY code) FROM public.fiscal_ncm_changes
   WHERE source_version = 'Vigente em 02/01/2027'),
  'removed:00000001,removed:00000002,added:00006001',
  'each change is logged per code');

SELECT is(public.sync_fiscal_ncm('Vigente em 03/01/2027', 'h3', pg_temp.feed(6001, 500)) ->> 'status', 'held',
  'a feed removing more than 2% is held for review');
SELECT is((SELECT count(*)::int FROM public.fiscal_ncm_codes WHERE removed_at IS NULL), 5999,
  'a held feed changes no code');
SELECT throws_ok($$ SELECT public.sync_fiscal_ncm('v', 'h4', '[{"code":"123","description":"x","validFrom":"2022-01-01"}]') $$,
  '22023', NULL, 'a malformed code is refused');

SELECT lives_ok($$ SELECT public.record_fiscal_sync_failure('ncm', 'timeout') $$, 'a failure is recorded');
RESET ROLE;
SELECT is((SELECT last_sync_status FROM public.fiscal_reference_datasets WHERE key = 'ncm'), 'failed',
  'the last failure shows on the dataset');

SELECT ok(private.check_fiscal_reference_datasets(current_date + 10) > 0, 'overdue datasets are flagged');
SELECT is(
  (SELECT overdue_since FROM public.fiscal_reference_datasets WHERE key = 'interstate_rates'), current_date + 10,
  'a never verified dataset is overdue');
SELECT private.mark_fiscal_dataset_verified('interstate_rates', current_date, 'RSF 13/2012 checked');
SELECT is(
  (SELECT overdue_since FROM public.fiscal_reference_datasets WHERE key = 'interstate_rates'), NULL,
  'a human verification clears the flag');

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.sync_fiscal_ncm('v', 'h', '[]') $$, '42501', NULL,
  'a signed-in user cannot sync the table');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
