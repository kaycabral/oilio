-- Customer fiscal data (20261231200100_customer_fiscal_data.sql): the NF-e
-- recipient is a customer. The profile carries CPF or CNPJ, ICMS status and
-- address with the IBGE code found by city name; a company is registered by its CNPJ; the NF-e
-- snapshots the customer and refuses one with missing data.
BEGIN;
SELECT plan(20);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('pro', 'p@t', 'Pro', true, true, now(), now(), now()),
  ('maria', NULL, 'Maria Silva', false, false, NULL, now(), now()),
  ('self', 's@t', 'Self Managed', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org', 'org_pro', 'pro', 'member_operator', 'active', now(), '{}'::jsonb, now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Loja', 'loja', 'America/Manaus', 'fixed', 'company',
   '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now());
INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org', 'unit-a');
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org', 'c-maria', 'maria', now(), now()),
  ('org', 'c-self', 'self', now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_id, public_visible, sku, unit_stock, measure_unit, ncm, created_at, updated_at) VALUES
  ('org', 'pomada', 'product', 'Pomada', 3000, 'visible', true, 'unit-a', false, 'POM', '{"unit-a": 10}', 'un', '33059000', now(), now());
INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org', 'ord-1', 'unit-a', 'c-maria', 'closed', now(), 'pix', 0, 3000, 3000,
   '[{"id":"i1","kind":"product","refId":"pomada","name":"Pomada","quantity":1,"unitPriceCents":3000}]', now(), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

CREATE FUNCTION pg_temp.address(p_number text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('postalCode', '01001000', 'state', 'SP', 'city', 'São Paulo',
    'neighborhood', 'Sé', 'street', 'Praça da Sé', 'number', p_number, 'complement', NULL)
$$;

SET LOCAL ROLE service_role;
SELECT public.nfce_store_certificate('org', 'unit-a', 'UEZY', 'pass', '11222333000181', now() + interval '1 year');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT public.save_unit_nfce_settings('org', 'unit-a', false, '053456785',
  '1302603', 1, 51, NULL, NULL, '5102', '102', '49', '00', 0, 0, 0, '000', '000001', false);
SELECT public.save_unit_nfe_settings('org', 'unit-a', true, 1, 1);

SELECT throws_ok($$SELECT public.nfe_reserve('org', 'ord-1', p_returns_document_id => NULL,
  p_customer_id => 'c-maria')$$,
  'P0001', 'recipient_incomplete', 'a customer without fiscal data cannot receive an NF-e');

SELECT public.update_customer_profile('org', 'c-maria', '', '52998224725',
  pg_temp.address(NULL));
SELECT is(public.nfe_reserve('org', 'ord-1', p_returns_document_id => NULL,
  p_customer_id => 'c-maria') #>> '{recipient,name}',
  'Maria Silva', 'a person goes on the NF-e with the customer name');
SELECT is(public.nfe_reserve('org', 'ord-1', NULL, NULL, NULL::jsonb, 'c-maria') #>> '{recipient,name}',
  'Maria Silva', 'the call with the old recipient argument keeps working during the deploy');
SELECT is((SELECT recipient ->> 'number' FROM public.nfe_documents WHERE order_id = 'ord-1'),
  'S/N', 'a missing street number goes as S/N');
SELECT is((SELECT recipient ->> 'cityIbgeCode' FROM public.nfe_documents WHERE order_id = 'ord-1'),
  '3550308', 'the IBGE code comes from the city and the state');
SELECT is((SELECT address ->> 'cityIbgeCode' FROM public.users WHERE uid = 'maria'),
  '3550308', 'the profile keeps the IBGE code it found');
SELECT is((SELECT customer_id FROM public.nfe_documents WHERE order_id = 'ord-1'),
  'c-maria', 'the NF-e points at the customer');
SELECT is((SELECT recipient ->> 'ieIndicator' FROM public.nfe_documents WHERE order_id = 'ord-1'),
  '9', 'a customer without ICMS status is not a contributor');

SELECT throws_ok($$SELECT public.update_customer_profile('org', 'c-maria', '', '11444777000161',
  pg_temp.address('10'), '', 9::smallint, NULL)$$,
  '22023', 'legal_name_required', 'a CNPJ needs the legal name');
SELECT throws_ok($$SELECT public.update_customer_profile('org', 'c-maria', '', '52998224725',
  pg_temp.address('10'), NULL, 1::smallint, NULL)$$,
  '22023', 'invalid_state_registration', 'an ICMS contributor needs the state registration');
SELECT throws_ok($$SELECT public.update_customer_profile('org', 'c-maria', '', '52998224725',
  '{"postalCode":"01001000","cityIbgeCode":"35"}'::jsonb)$$,
  '22023', 'invalid_city_ibge_code', 'the IBGE code has 7 digits');
SELECT throws_ok($$SELECT public.update_customer_profile('org', 'c-self', '', '11144477735', NULL)$$,
  '42501', NULL, 'a customer with an account keeps managing their own profile');

SELECT lives_ok($$SELECT public.register_fiscal_customer('org', 'unit-a', '', 'compras@acme.test',
  '11444777000161', pg_temp.address('100'), 'Acme Comércio Ltda', 1::smallint, '110.042.490.114')$$,
  'a company is registered as a customer by its CNPJ');
SELECT is((SELECT u.tax_identity FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE u.tax_identity ->> 'taxId' = '11444777000161'),
  '{"kind":"company","taxId":"11444777000161","legalName":"Acme Comércio Ltda","tradeName":null,"ieIndicator":1,"stateRegistration":"110042490114"}'::jsonb,
  'the company keeps legal name and state registration');
SELECT is(public.register_fiscal_customer('org', 'unit-a', 'Acme', NULL, '11444777000161', NULL,
  'Acme Comércio Ltda', 1::smallint, '110042490114'),
  (SELECT c.id FROM public.customers c JOIN public.users u ON u.uid = c.user_id
   WHERE u.tax_identity ->> 'taxId' = '11444777000161'),
  'the same CNPJ is the same customer');
SELECT throws_ok($$SELECT public.update_customer_profile('org', 'c-maria', '', '11444777000161',
  pg_temp.address('10'), 'Outra', 9::smallint, NULL)$$,
  '23505', NULL, 'a tax id belongs to one customer in the org');

SELECT is(public.nfe_reserve('org', 'ord-1', p_returns_document_id => NULL, p_customer_id =>
    public.register_fiscal_customer('org', 'unit-a', '', NULL, '11444777000161', NULL, 'Acme Comércio Ltda', 1::smallint, '110042490114'))
  #>> '{recipient,name}', 'Acme Comércio Ltda', 'a company goes on the NF-e with its legal name');
SELECT is((SELECT recipient ->> 'stateRegistration' FROM public.nfe_documents WHERE order_id = 'ord-1'),
  '110042490114', 'the snapshot carries the state registration');

SELECT public.update_customer('org', 'c-maria', 'Maria Silva', '');
SELECT is((SELECT mobile FROM public.users WHERE uid = 'maria'), NULL,
  'a customer may have no WhatsApp');

SELECT pg_temp.act_as('pro');
SELECT throws_ok($$SELECT public.register_fiscal_customer('org', 'unit-a', 'X', NULL,
  '52998224725', NULL)$$, '42501', NULL, 'who neither charges nor manages customers cannot register');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
