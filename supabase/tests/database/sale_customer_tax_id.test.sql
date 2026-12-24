-- CPF on the note and the customer of a sale (20270114100000_sale_customer_tax_id.sql):
-- a customer is found by id or by the CPF typed for the note, only in the
-- unit and only for who charges; a closed sale without customer is linked to
-- the customer found and the link can be undone; the CPF is saved on a
-- customer without one; the NFC-e names the consumer only when the note goes
-- to the sale's own customer.
BEGIN;
SELECT plan(19);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at, tax_identity) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now(), NULL),
  ('pro', 'p@t', 'Pro', true, true, now(), now(), now(), NULL),
  ('maria', NULL, 'Maria Silva', false, false, NULL, now(), now(),
   '{"kind":"individual","taxId":"52998224725","ieIndicator":9,"stateRegistration":null}'),
  ('joao', NULL, 'João Souza', false, false, NULL, now(), now(), NULL),
  ('far', NULL, 'Far Away', false, false, NULL, now(), now(),
   '{"kind":"individual","taxId":"11144477735","ieIndicator":9,"stateRegistration":null}');
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org', 'org_pro', 'pro', 'member_operator', 'active', now(), '{}'::jsonb, now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Loja', 'loja', 'America/Manaus', 'fixed', 'company',
   '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now()),
  ('org', 'unit-b', 'Outra', 'outra', 'America/Manaus', 'fixed', 'company', '{}', '{}', '{}', now(), now());
INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org', 'unit-a');
INSERT INTO public.customers (org_id, id, user_id, home_unit_id, created_at, updated_at) VALUES
  ('org', 'c-maria', 'maria', 'unit-a', now(), now()),
  ('org', 'c-joao', 'joao', 'unit-a', now(), now()),
  ('org', 'c-far', 'far', 'unit-b', now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_id, public_visible, sku, unit_stock, measure_unit, ncm, created_at, updated_at) VALUES
  ('org', 'pomada', 'product', 'Pomada', 3000, 'visible', true, 'unit-a', false, 'POM', '{"unit-a": 10}', 'un', '33059000', now(), now());
INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org', 'ord-1', 'unit-a', NULL, 'closed', now(), 'pix', 0, 3000, 3000,
   '[{"id":"i1","kind":"product","refId":"pomada","name":"Pomada","quantity":1,"unitPriceCents":3000}]', now(), now()),
  ('org', 'ord-open', 'unit-a', NULL, 'open', NULL, NULL, 0, 3000, 3000,
   '[{"id":"i1","kind":"product","refId":"pomada","name":"Pomada","quantity":1,"unitPriceCents":3000}]', now(), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SET LOCAL ROLE service_role;
SELECT public.nfce_store_certificate('org', 'unit-a', 'UEZY', 'pass', '11222333000181', now() + interval '1 year');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT public.save_unit_nfce_settings('org', 'unit-a', true, '053456785',
  '1302603', 1, 51, NULL, NULL, '5102', '102', '49', '00', 0, 0, 0, '000', '000001', false);

SELECT is(public.sale_customer('org', 'unit-a', NULL, '529.982.247-25') ->> 'id', 'c-maria',
  'the CPF typed for the note finds the customer');
SELECT is(public.sale_customer('org', 'unit-a', 'c-maria', NULL) ->> 'taxId', '52998224725',
  'a customer picked for the sale brings the CPF on file');
SELECT is(public.sale_customer('org', 'unit-a', NULL, '52998224725') ->> 'name', 'Maria Silva',
  'the customer found carries the name');
SELECT is(public.sale_customer('org', 'unit-a', NULL, '11144477735'), NULL,
  'a customer of another unit is not found');
SELECT is(public.sale_customer('org', 'unit-a', NULL, '39053344705'), NULL,
  'an unknown CPF finds nobody and creates nothing');
SELECT is((SELECT count(*) FROM public.customers WHERE org_id = 'org'), 3::bigint,
  'no customer was created');

SELECT throws_ok($$SELECT public.link_order_customer('org', 'ord-open', 'c-maria', NULL)$$,
  'P0001', 'order_not_closed', 'only a closed sale is linked here');
SELECT lives_ok($$SELECT public.link_order_customer('org', 'ord-1', 'c-maria', NULL)$$,
  'a closed sale without customer is linked to the customer found');
SELECT is((SELECT customer_id FROM public.orders WHERE id = 'ord-1'), 'c-maria', 'the sale has the customer');
SELECT is(public.nfce_reserve('org', 'ord-1', '52998224725') ->> 'buyerName', 'Maria Silva',
  'the note to the sale''s own customer carries their name');
SELECT is(public.nfce_reserve('org', 'ord-1', '39053344705') ->> 'buyerName', NULL,
  'a note to another person goes without the customer name');
SELECT throws_ok($$SELECT public.link_order_customer('org', 'ord-1', 'c-joao', NULL)$$,
  '40001', 'order_changed', 'a link over a customer someone else set is refused');
SELECT lives_ok($$SELECT public.link_order_customer('org', 'ord-1', NULL, 'c-maria')$$,
  'the link is undone');
SELECT is((SELECT customer_id FROM public.orders WHERE id = 'ord-1'), NULL, 'the sale is back without customer');
SELECT throws_ok($$SELECT public.link_order_customer('org', 'ord-1', 'c-far', NULL)$$,
  'P0002', 'customer_not_found', 'a customer of another unit is not linked');

SELECT lives_ok($$SELECT public.save_customer_tax_id('org', 'c-joao', '390.533.447-05')$$,
  'the CPF is saved on a customer without one');
SELECT throws_ok($$SELECT public.save_customer_tax_id('org', 'c-maria', '39053344705')$$,
  'P0001', 'tax_id_on_file', 'a CPF on file is not overwritten');

SELECT pg_temp.act_as('pro');
SELECT throws_ok($$SELECT public.sale_customer('org', 'unit-a', NULL, '52998224725')$$,
  '42501', 'not_allowed', 'who does not charge cannot look customers up by CPF');
SELECT throws_ok($$SELECT public.save_customer_tax_id('org', 'c-maria', '39053344705')$$,
  '42501', 'not_allowed', 'who neither charges nor manages customers cannot save a CPF');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
