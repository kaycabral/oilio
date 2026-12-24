-- One fiscal model per sale (20261231100040_fiscal_one_model_per_sale.sql):
-- a sale with an authorized NF-e refuses an NFC-e and vice versa, while the
-- NF-e of return of an authorized sale stays allowed.
BEGIN;
SELECT plan(5);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('pro', 'p@t', 'Pro', true, true, now(), now(), now()),
  ('outsider', 'x@t', 'Outsider', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now()),
  ('other', 'other', 'Other', 'other', 'barbershop', 'outsider', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org', 'org_pro', 'pro', 'member_operator', 'active', now(), '{}'::jsonb, now()),
  ('other', 'other_owner', 'outsider', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Loja', 'loja', 'America/Manaus', 'fixed', 'company',
   '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now());
INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org', 'unit-a');
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_id, public_visible, sku, unit_stock, measure_unit, ncm, created_at, updated_at) VALUES
  ('org', 'pomada', 'product', 'Pomada', 3000, 'visible', true, 'unit-a', false, 'POM', '{}', 'un', '33059000', now(), now());
INSERT INTO public.orders (org_id, id, unit_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org', 'ord-1', 'unit-a', 'closed', now(), 'pix', 0, 3000, 3000,
   '[{"id":"i1","kind":"product","refId":"pomada","name":"Pomada","quantity":1,"unitPriceCents":3000}]', now(), now()),
  ('org', 'ord-2', 'unit-a', 'closed', now(), 'pix', 0, 3000, 3000,
   '[{"id":"i1","kind":"product","refId":"pomada","name":"Pomada","quantity":1,"unitPriceCents":3000}]', now(), now());

CREATE FUNCTION pg_temp.customer() RETURNS text LANGUAGE sql AS $$
  SELECT public.register_fiscal_customer('org', 'unit-a', '', NULL, '11222333000181',
    jsonb_build_object('postalCode', '01001000', 'state', 'SP', 'city', 'São Paulo',
      'neighborhood', 'Centro', 'street', 'Rua B', 'number', '10', 'complement', NULL),
    'Cliente Ltda', 1::smallint, '110042490114')
$$;

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SET LOCAL ROLE service_role;
SELECT public.nfce_store_certificate('org', 'unit-a', 'UEZY', 'pass', '11222333000181', now() + interval '1 year');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT public.save_unit_nfce_settings('org', 'unit-a', true,
  '053456785', '1302603', 1, 1, NULL, NULL, '5102', '102', '49', '00', 0, 0, 0, '000', '000001', false);
SELECT public.save_unit_nfe_settings('org', 'unit-a', true, 1, 1);
SELECT public.nfe_reserve('org', 'ord-1', p_returns_document_id => NULL,
  p_customer_id => pg_temp.customer());
SELECT public.nfce_reserve('org', 'ord-2', NULL);
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfe_record_attempt('org', (SELECT id FROM public.nfe_documents WHERE order_id = 'ord-1'),
  repeat('1', 44), '<NFe/>', 3000, 1::smallint);
SELECT public.nfe_finish('org', (SELECT id FROM public.nfe_documents WHERE order_id = 'ord-1'),
  'authorized', 100, 'Autorizado', '113000000000001', now(), '<nfeProc/>', '<html/>');
SELECT public.nfce_record_attempt('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-2'),
  '13261211222333000181650010000000021000000021', '<NFe/>', 1200);
SELECT public.nfce_finish('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-2'),
  'authorized', 100, 'Autorizado', '113260000000001', now(), '<nfeProc/>', NULL);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.nfce_reserve('org', 'ord-1', NULL)$$,
  'P0001', 'nfe_already_issued', 'a sale with an authorized NF-e refuses an NFC-e');
SELECT is((SELECT count(*)::int FROM public.fiscal_documents WHERE order_id = 'ord-1'), 0,
  'no NFC-e number is spent on the refused sale');
SELECT throws_ok($$SELECT public.nfe_reserve('org', 'ord-2', p_returns_document_id => NULL,
  p_customer_id => pg_temp.customer())$$,
  'P0001', 'nfce_already_issued', 'a sale with an authorized NFC-e refuses an NF-e');
SELECT is((SELECT count(*)::int FROM public.nfe_documents WHERE order_id = 'ord-2'), 0,
  'no NF-e number is spent on the refused sale');
SELECT lives_ok($$SELECT public.nfe_reserve('org', 'ord-1', p_returns_document_id => (SELECT id FROM public.nfe_documents WHERE order_id = 'ord-1' AND purpose = 'sale'))$$,
  'the return of the authorized NF-e is still reserved');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
