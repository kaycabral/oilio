-- Lead QR scans (20270101920000_lead_qr_scans.sql): only the service role
-- touches the table, and the row carries no free text beyond the slug.
BEGIN;
SELECT plan(7);

SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.lead_qr_scans'::regclass),
  'RLS is enabled and forced');
SELECT ok(NOT has_table_privilege('anon', 'public.lead_qr_scans', 'SELECT, INSERT'), 'anon has no access');
SELECT ok(NOT has_table_privilege('authenticated', 'public.lead_qr_scans', 'SELECT, INSERT'),
  'authenticated has no access');

SET LOCAL ROLE service_role;
SELECT lives_ok($$ INSERT INTO public.lead_qr_scans (store, device) VALUES ('tj-ferragem', 'mobile') $$,
  'the service role records a scan');
SELECT is((SELECT count(*)::int FROM public.lead_qr_scans WHERE store = 'tj-ferragem'), 1, 'the service role reads it');
SELECT throws_ok($$ INSERT INTO public.lead_qr_scans (store, device) VALUES ('TJ_Ferragem', 'mobile') $$,
  '23514', NULL, 'the slug must match the QR format');
SELECT throws_ok($$ INSERT INTO public.lead_qr_scans (store, device) VALUES ('tj', 'Mozilla/5.0') $$,
  '23514', NULL, 'the device is a coarse class, never the User-Agent');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
