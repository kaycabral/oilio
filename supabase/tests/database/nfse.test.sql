-- NFS-e (20261219100000_nfse.sql): who configures and issues, service codes
-- on the catalog, numbering without gaps on rejection, one live NFS-e per
-- order, replacement and cancellation.
BEGIN;
SELECT plan(23);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('clerk', 'c@t', 'Clerk', true, true, now(), now(), now()),
  ('outsider', 'x@t', 'Outsider', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now()),
  ('other', 'other', 'Other', 'other', 'barbershop', 'outsider', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org', 'org_clerk', 'clerk', 'receptionist', 'active', now(), private.default_permissions('receptionist'), now()),
  ('other', 'other_owner', 'outsider', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Barbearia', 'barbearia', 'America/Manaus', 'fixed', 'company',
   '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now());
INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org', 'unit-a');

SELECT throws_ok($$INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_id, public_visible, duration_minutes, required_resources, fiscal, created_at, updated_at)
  VALUES ('org', 'bad', 'service', 'Bad', 100, 'visible', true, 'unit-a', false, 30, '[]', '{"service":{"nationalCode":"1"}}', now(), now())$$,
  '23514', NULL, 'a malformed cTribNac is refused');
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_id, public_visible, duration_minutes, required_resources, fiscal, created_at, updated_at) VALUES
  ('org', 'corte', 'service', 'Corte', 5000, 'visible', true, 'unit-a', false, 30, '[]',
   '{"service":{"nationalCode":"060101","nbs":"126021000"},"ibsCbs":{"cst":"000","classification":"000001"}}', now(), now());
INSERT INTO public.orders (org_id, id, unit_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org', 'ord-1', 'unit-a', 'closed', now(), 'pix', 0, 5000, 5000,
   '[{"id":"i1","kind":"service","refId":"corte","name":"Corte","quantity":1,"unitPriceCents":5000}]', now(), now()),
  ('org', 'ord-prod', 'unit-a', 'closed', now(), 'pix', 0, 100, 100,
   '[{"id":"i1","kind":"product","refId":"x","name":"Pomada","quantity":1,"unitPriceCents":100}]', now(), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('outsider');
SELECT throws_ok($$SELECT public.save_unit_nfse_settings('org', 'unit-a', false, 
  '123', '1302603', 1, 1, '060101', NULL, 2, 0::smallint, false, '100301', '000', '000001', 6)$$,
  '42501', NULL, 'someone outside the org cannot configure the unit');

SELECT pg_temp.act_as('clerk');
SELECT throws_ok($$SELECT public.save_unit_nfse_settings('org', 'unit-a', false, 
  '123', '1302603', 1, 1, '060101', NULL, 2, 0::smallint, false, '100301', '000', '000001', 6)$$,
  '42501', NULL, 'only who manages the unit configures it');

SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.save_unit_nfse_settings('org', 'unit-a', true, 
  '123', '1302603', 1, 1, NULL, NULL, 2, 0::smallint, false, '100301', '000', '000001', 6)$$,
  '23514', NULL, 'issuing cannot be enabled without the service code');
SELECT throws_ok($$SELECT public.save_unit_nfse_settings('org', 'unit-a', false, 
  '123', '1302603', 1, 1, '060101', NULL, 6, 0::smallint, false, '100301', '000', '000001', 6)$$,
  '23514', NULL, 'the ISS rate stays within 5%');
SELECT lives_ok($$SELECT public.save_unit_nfse_settings('org', 'unit-a', true, 
  '123', '1302603', 1, 1, '060101', NULL, 2, 0::smallint, true, '100301', '000', '000001', 6)$$,
  'the owner saves the setup');
SELECT throws_ok($$SELECT public.nfse_reserve('org', 'ord-1', NULL, NULL)$$,
  'P0001', 'certificate_missing', 'issuing needs the unit certificate');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfce_store_certificate('org', 'unit-a', 'UEZY', 'pass', '11222333000181', now() + interval '1 year');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.nfse_reserve('org', 'ord-prod', NULL, NULL)$$,
  'P0001', 'no_services', 'an order without services has no NFS-e');
SELECT is(public.nfse_reserve('org', 'ord-1', '123.456.789-09', NULL) #>> '{order,items,0,fiscal,service,nationalCode}',
  '060101', 'the reservation carries each service code');
SELECT is((SELECT number FROM public.nfse_documents WHERE org_id = 'org' AND order_id = 'ord-1'), 1,
  'the first DPS takes number 1');
SELECT is((SELECT customer_tax_id FROM public.nfse_documents WHERE org_id = 'org' AND order_id = 'ord-1'), '12345678909',
  'the customer keeps only digits');
SELECT is(public.nfse_reserve('org', 'ord-1', NULL, NULL) ->> 'number', '1',
  'a pending attempt keeps its number');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfse_finish('org', (SELECT id FROM public.nfse_documents WHERE org_id = 'org' AND order_id = 'ord-1'),
  'rejected', 'E0001 erro', NULL, NULL, NULL);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is(public.nfse_reserve('org', 'ord-1', '11.222.333/0001-81', NULL, ' Empresa Teste ')
  ->> 'number', '1', 'a rejected attempt is retried with the same number');
SELECT is((SELECT customer_name FROM public.nfse_documents WHERE org_id = 'org' AND order_id = 'ord-1'), 'Empresa Teste',
  'the taker name is kept next to the CPF/CNPJ');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfse_finish('org', (SELECT id FROM public.nfse_documents WHERE org_id = 'org' AND order_id = 'ord-1'),
  'issued', NULL, repeat('1', 50), '<NFSe/>', 'https://danfse');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.nfse_reserve('org', 'ord-1', NULL, NULL)$$,
  '23505', 'already_issued', 'an order has one live NFS-e');
SELECT is(public.nfse_reserve('org', 'ord-1', NULL,
  (SELECT id FROM public.nfse_documents WHERE org_id = 'org' AND order_id = 'ord-1')) ->> 'number', '2',
  'a replacement takes the next number');
SELECT is((SELECT customer_tax_id || ' ' || customer_name FROM public.nfse_documents WHERE org_id = 'org' AND number = 2),
  '11222333000181 Empresa Teste', 'a replacement reuses the replaced taker');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfse_finish('org', (SELECT id FROM public.nfse_documents WHERE org_id = 'org' AND number = 2),
  'issued', NULL, repeat('2', 50), '<NFSe/>', 'https://danfse');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is((SELECT status FROM public.nfse_documents WHERE number = 1), 'replaced',
  'the replaced NFS-e is marked when the replacement is issued');
SELECT is(public.nfse_begin_cancel('org', (SELECT id FROM public.nfse_documents WHERE org_id = 'org' AND number = 2)) ->> 'taxId',
  '11222333000181', 'cancelling gets the author CNPJ');
SELECT throws_ok($$SELECT xml FROM public.nfse_documents$$,
  '42501', NULL, 'the legal XML stays with the service');
SELECT throws_ok($$SELECT public.nfse_finish_cancel('org', 'x', 'motivo', '<e/>')$$,
  '42501', NULL, 'members cannot record a cancellation');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfse_finish_cancel('org', (SELECT id FROM public.nfse_documents WHERE org_id = 'org' AND number = 2),
  'Servico nao prestado', '<evento/>');
SELECT is((SELECT status FROM public.nfse_documents WHERE org_id = 'org' AND number = 2), 'cancelled',
  'the cancellation is recorded');
SELECT throws_ok($$INSERT INTO public.nfse_documents (org_id, unit_id, order_id, environment,
  series, number, customer_name) VALUES ('org', 'unit-a', 'ord-1', 'homologation', 1, 99, 'Sem CPF')$$,
  '23514', NULL, 'a taker name needs the CPF/CNPJ');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
