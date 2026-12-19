-- NFC-e (20261217100000_nfce.sql): who configures and issues, secrets only
-- for the service role, numbering without gaps on rejection, one live
-- document per order, and the cancellation path.
BEGIN;
SELECT plan(25);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('outsider', 'x@t', 'Outsider', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now()),
  ('other', 'other', 'Other', 'other', 'barbershop', 'outsider', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('other', 'other_owner', 'outsider', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Loja', 'loja', 'America/Manaus', 'fixed', 'company',
   '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, sku, unit_id, public_visible, ncm, created_at, updated_at) VALUES
  ('org', 'cimento', 'product', 'Cimento', 3990, 'visible', true, 'CIM', 'unit-a', false, '25232910', now(), now()),
  ('org', 'sem-ncm', 'product', 'Prego', 100, 'visible', true, 'PRE', 'unit-a', false, NULL, now(), now());
INSERT INTO public.orders (org_id, id, unit_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org', 'ord-1', 'unit-a', 'closed', now(), 'pix', 0, 7980, 7980,
   '[{"id":"i1","kind":"product","refId":"cimento","name":"Cimento","quantity":2,"unitPriceCents":3990}]', now(), now()),
  ('org', 'ord-ncm', 'unit-a', 'closed', now(), 'cash', 0, 100, 100,
   '[{"id":"i1","kind":"product","refId":"sem-ncm","name":"Prego","quantity":1,"unitPriceCents":100}]', now(), now()),
  ('org', 'ord-open', 'unit-a', 'open', NULL, NULL, 0, 3990, 3990,
   '[{"id":"i1","kind":"product","refId":"cimento","name":"Cimento","quantity":1,"unitPriceCents":3990}]', now(), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('outsider');
SELECT throws_ok($$SELECT public.save_unit_nfce_settings('org', 'unit-a', false, 
  '053456789', '1302603', 1, 1, '1', 'csc', '5102', '102', '49', '00', 0, 0, 0, '000', '000001', false)$$,
  '42501', NULL, 'someone outside the org cannot configure the unit');
SELECT is(public.nfce_can_configure('org', 'unit-a'), false, 'nor upload its certificate');

SELECT pg_temp.act_as('owner');
SELECT is(public.nfce_can_configure('org', 'unit-a'), true, 'the owner may upload the certificate');
SELECT lives_ok($$SELECT public.save_unit_nfce_settings('org', 'unit-a', false, 
  '05.345.678-9', '1302603', 1, 1, '000001', 'CSC-SECRET', '5102', '102', '49', '00', 0, 0, 0, '000', '000001', false)$$,
  'the owner saves the setup');
SELECT is((SELECT state_registration FROM public.unit_nfce_settings WHERE unit_id = 'unit-a'),
  '053456789', 'the state registration keeps only digits');
SELECT throws_ok($$SELECT public.save_unit_nfce_settings('org', 'unit-a', true, 
  '053456789', '1302603', 1, 1, '000001', NULL, '5102', '102', '49', '00', 0, 0, 0, '000', '000001', false)$$,
  '23514', NULL, 'issuing cannot be enabled without a certificate');
SELECT throws_ok($$SELECT csc_secret_id FROM public.unit_nfce_settings$$,
  '42501', NULL, 'members never read the secret ids');
SELECT throws_ok($$SELECT public.nfce_secrets('org', 'unit-a')$$,
  '42501', NULL, 'members never read the secrets');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT lives_ok($$SELECT public.nfce_store_certificate('org', 'unit-a', 'UEZY', 'pass',
  '11222333000181', now() + interval '1 year')$$, 'the service stores the validated certificate');
SELECT is(public.nfce_secrets('org', 'unit-a'),
  '{"certificate":"UEZY","password":"pass","csc":"CSC-SECRET"}'::jsonb,
  'the service reads the secrets back');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT lives_ok($$SELECT public.save_unit_nfce_settings('org', 'unit-a', true, 
  '053456789', '1302603', 1, 1, '000001', NULL, '5102', '102', '49', '00', 0, 0, 0, '000', '000001', false)$$,
  'with the certificate, issuing is enabled and the CSC kept');
SELECT throws_ok($$SELECT public.nfce_reserve('org', 'ord-1', NULL)$$,
  '42501', NULL, 'a unit without a paid plan does not issue');
RESET ROLE;

INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org', 'unit-a');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.nfce_reserve('org', 'ord-open', NULL)$$,
  'P0001', 'order_not_closed', 'only a closed order is invoiced');
SELECT throws_ok($$SELECT public.nfce_reserve('org', 'ord-ncm', NULL)$$,
  'P0001', 'product_without_ncm', 'every product needs its NCM');
SELECT is((public.nfce_reserve('org', 'ord-1', '123.456.789-09') ->> 'number')::int, 1,
  'the first invoice takes number 1');
SELECT is((public.nfce_reserve('org', 'ord-1', '12345678909') ->> 'number')::int, 1,
  'retrying a pending invoice keeps its number');
SELECT is(public.nfce_reserve('org', 'ord-1', '12345678909') #>> '{order,items,0,code}', '000001',
  'the reservation carries the per-org item code for cProd');
SELECT is((SELECT next_number FROM public.unit_nfce_settings WHERE unit_id = 'unit-a'), 2,
  'the counter moved once');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfce_finish('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-1'),
  'rejected', 225, 'Falha no Schema', NULL, NULL, NULL, NULL);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is((public.nfce_reserve('org', 'ord-1', NULL) ->> 'number')::int, 1,
  'after a rejection the order retries with the same number');
SELECT is((SELECT count(*)::int FROM public.fiscal_documents WHERE order_id = 'ord-1'), 1,
  'the rejected attempt is reused, not duplicated');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfce_record_attempt('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-1'),
  '13261211222333000181650010000000011123456780', '<NFe/>', 7980);
SELECT public.nfce_finish('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-1'),
  'authorized', 100, 'Autorizado', '113260000000001', now(), '<nfeProc/>', '<html/>');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.nfce_reserve('org', 'ord-1', NULL)$$,
  '23505', 'already_issued', 'an order is invoiced once');
SELECT is((SELECT status FROM public.fiscal_documents WHERE order_id = 'ord-1'), 'authorized',
  'members read the invoice');
SELECT is(public.nfce_begin_cancel('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-1')) ->> 'protocol',
  '113260000000001', 'cancelling starts from the authorization protocol');
SELECT pg_temp.act_as('outsider');
SELECT is((SELECT count(*)::int FROM public.fiscal_documents), 0, 'other orgs see nothing');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfce_finish_cancel('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-1'),
  'Venda desfeita pelo cliente', '113260000000002', '<procEventoNFe/>');
RESET ROLE;

SELECT is((SELECT status FROM public.fiscal_documents WHERE order_id = 'ord-1'), 'cancelled',
  'the cancellation is recorded');

SELECT * FROM finish();
ROLLBACK;
