-- Lead QR scans (20270101970000_lead_qr_scans.sql): only the service role
-- touches the table and records scans; a scan is attributed to the issuing
-- org/unit/note only when the note belongs to the slug's org; erasing the org
-- deletes its scans.
BEGIN;
SELECT plan(16);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-a', 'a@t', 'A', true, true, now(), now()),
  ('owner-b', 'b@t', 'B', true, true, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-a', 'org-a', ' TJ Ferragem ', 'tj-ferragem', 'barbershop', 'owner-a', '{}', now(), now()),
  ('org-b', 'org-b', 'Other', 'other', 'barbershop', 'owner-b', '{}', now(), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-a', 'unit-a', 'Unit A', 'unit-a', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now()),
  ('org-b', 'unit-b', 'Unit B', 'unit-b', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());
INSERT INTO public.orders (org_id, id, unit_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org-a', 'ord-a', 'unit-a', 'closed', now(), 'cash', 0, 0, 0, '[]', now(), now()),
  ('org-b', 'ord-b', 'unit-b', 'closed', now(), 'cash', 0, 0, 0, '[]', now(), now());
INSERT INTO public.fiscal_documents (org_id, id, unit_id, order_id, environment, series, number, status, created_by) VALUES
  ('org-a', 'doc-a', 'unit-a', 'ord-a', 'homologation', 1, 1, 'pending', 'owner-a'),
  ('org-b', 'doc-b', 'unit-b', 'ord-b', 'homologation', 1, 1, 'pending', 'owner-b');

SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public.lead_qr_scans'::regclass),
  'RLS is enabled and forced');
SELECT ok(NOT has_table_privilege('anon', 'public.lead_qr_scans', 'SELECT, INSERT'), 'anon has no table access');
SELECT ok(NOT has_table_privilege('authenticated', 'public.lead_qr_scans', 'SELECT, INSERT'),
  'authenticated has no table access');
SELECT ok(NOT has_function_privilege('anon', 'public.record_lead_qr_scan(text, text, text, text, text, text)', 'EXECUTE'),
  'anon cannot record scans');
SELECT ok(NOT has_function_privilege('authenticated', 'public.record_lead_qr_scan(text, text, text, text, text, text)', 'EXECUTE'),
  'authenticated cannot record scans');

SET LOCAL ROLE service_role;
SELECT is(public.record_lead_qr_scan('tj-ferragem', 'doc-a', NULL, NULL, NULL, 'mobile'), 'TJ Ferragem',
  'answers the trimmed store name');
SELECT is((SELECT row(org_id, unit_id, document_id, source, medium, campaign, device)::text
           FROM public.lead_qr_scans ORDER BY id DESC LIMIT 1),
  row('org-a', 'unit-a', 'doc-a', 'nfce', 'qr', 'danfe', 'mobile')::text,
  'attributes the scan to the issuing org, unit and note with the default utm tags');

SELECT public.record_lead_qr_scan('tj-ferragem', 'doc-b', 'flyer', 'paper', 'natal', 'desktop');
SELECT is((SELECT row(org_id, unit_id, document_id, source, medium, campaign)::text
           FROM public.lead_qr_scans ORDER BY id DESC LIMIT 1),
  row('org-a', NULL, NULL, 'flyer', 'paper', 'natal')::text,
  'a note from another org is dropped; the utm overrides are kept');

SELECT is(public.record_lead_qr_scan('nobody', 'doc-a', NULL, NULL, NULL, 'other'), NULL,
  'an unknown slug answers no name');
SELECT is((SELECT row(org_id, document_id)::text FROM public.lead_qr_scans ORDER BY id DESC LIMIT 1),
  row(NULL, NULL)::text, 'an unknown slug is recorded without attribution');

SELECT throws_ok($$ SELECT public.record_lead_qr_scan('TJ_Ferragem', NULL, NULL, NULL, NULL, 'mobile') $$,
  '23514', NULL, 'the slug must match the QR format');
SELECT throws_ok($$ SELECT public.record_lead_qr_scan('tj', NULL, NULL, NULL, NULL, 'Mozilla/5.0') $$,
  '23514', NULL, 'the device is a coarse class, never the User-Agent');
SELECT throws_ok($$ SELECT public.record_lead_qr_scan('tj', NULL, repeat('a', 33), NULL, NULL, 'mobile') $$,
  '23514', NULL, 'utm tags are short and plain');
SELECT throws_ok($$ INSERT INTO public.lead_qr_scans (store, document_id, device) VALUES ('tj', 'doc-a', 'mobile') $$,
  '23514', NULL, 'a note reference needs its org');
RESET ROLE;

UPDATE public.orgs SET erased_at = now() WHERE org_id = 'org-a';
SELECT is((SELECT count(*)::int FROM public.lead_qr_scans WHERE org_id = 'org-a'), 0, 'erasing the org deletes its scans');
SELECT is((SELECT count(*)::int FROM public.lead_qr_scans), 1, 'other scans stay');

SELECT * FROM finish();
ROLLBACK;
