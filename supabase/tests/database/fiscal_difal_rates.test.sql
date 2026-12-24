-- DIFAL rates per UF (20270104100000_fiscal_difal_rates.sql): seeded for the
-- 27 UFs, readable by signed-in users, written only by the service role, a
-- verified row needs its source and windows of one UF never overlap.
BEGIN;
SELECT plan(10);

SELECT is((SELECT count(DISTINCT uf)::int FROM public.fiscal_difal_rates), 27, 'every UF has a row');
SELECT is(
  (SELECT count(DISTINCT uf)::int FROM public.fiscal_difal_rates WHERE verified),
  27,
  'all 27 UFs verified against primary sources');
SELECT is(
  (SELECT string_agg(uf || ':' || internal_rate::int || ':' || coalesce(valid_from::text, '-'), ',' ORDER BY valid_from NULLS FIRST)
     FROM public.fiscal_difal_rates WHERE uf = 'MS'),
  'MS:17:-,MS:19:2027-03-11',
  'MS switches from 17% to 19% on 2027-03-11');
SELECT is(
  (SELECT count(*)::int FROM public.fiscal_difal_rates WHERE base_rule <> 'single'),
  0,
  'base única for every UF');

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT internal_rate FROM public.fiscal_difal_rates WHERE uf = 'SP'),
  18.00::numeric,
  'a signed-in user reads the rates');
SELECT throws_ok(
  $$UPDATE public.fiscal_difal_rates SET verified = true WHERE uf = 'MS'$$,
  '42501', NULL, 'a signed-in user cannot release a UF');
SELECT throws_ok(
  $$INSERT INTO public.fiscal_difal_rates (uf, internal_rate, reviewed_on) VALUES ('MS', 19, current_date)$$,
  '42501', NULL, 'a signed-in user cannot add a rate');
RESET ROLE;

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$SELECT 1 FROM public.fiscal_difal_rates$$,
  '42501', NULL, 'anon cannot read the rates');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT throws_ok(
  $$INSERT INTO public.fiscal_difal_rates (uf, internal_rate, valid_from, reviewed_on) VALUES ('SP', 20, DATE '2027-01-01', current_date)$$,
  '23P01', NULL, 'windows of one UF never overlap');
SELECT throws_ok(
  $$INSERT INTO public.fiscal_difal_rates (uf, internal_rate, verified, reviewed_on) VALUES ('XX', 20, true, current_date)$$,
  '23514', NULL, 'a verified rate needs its source');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
