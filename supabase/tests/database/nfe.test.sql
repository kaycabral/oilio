-- NF-e (20261220100000_nfe.sql): recipients (PII, who reads and writes),
-- unit setup and contingency, numbering without gaps on rejection, one live
-- sale per order, returns, correction letters, cancellation and voiding.
BEGIN;
SELECT plan(26);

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
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_ids, public_visible, sku, unit_stock, measure_unit, ncm, created_at, updated_at) VALUES
  ('org', 'pomada', 'product', 'Pomada', 3000, 'visible', true, '["unit-a"]', false, 'POM', '{}', 'un', '33059000', now(), now());
INSERT INTO public.orders (org_id, id, unit_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org', 'ord-1', 'unit-a', 'closed', now(), 'pix', 0, 3000, 3000,
   '[{"id":"i1","kind":"product","refId":"pomada","name":"Pomada","quantity":1,"unitPriceCents":3000}]', now(), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

CREATE FUNCTION pg_temp.save_recipient(p_org text, p_tax_id text, p_ie text, p_indicator smallint) RETURNS text
LANGUAGE sql AS $$
  SELECT public.save_fiscal_recipient(p_org, NULL, p_tax_id, 'Cliente Ltda', p_ie, p_indicator,
    NULL, 'Rua B', '10', NULL, 'Centro', '3550308', 'São Paulo', 'sp', '01001-000')
$$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('pro');
SELECT throws_ok($$SELECT pg_temp.save_recipient('org', '11222333000181', NULL, 9::smallint)$$,
  '42501', NULL, 'who does not charge cannot register recipients');

SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT pg_temp.save_recipient('org', '123', NULL, 9::smallint)$$,
  '23514', NULL, 'a malformed CNPJ/CPF is refused');
SELECT throws_ok($$SELECT pg_temp.save_recipient('org', '11222333000181', NULL, 1::smallint)$$,
  '23514', NULL, 'an ICMS contributor needs a state registration');
SELECT lives_ok($$SELECT pg_temp.save_recipient('org', '11.222.333/0001-81', '110042490114', 1::smallint)$$,
  'the owner registers a company recipient');
SELECT is((SELECT state || postal_code FROM public.fiscal_recipients WHERE tax_id = '11222333000181'),
  'SP01001000', 'the recipient keeps the state in capitals and the CEP digits');
SELECT throws_ok($$SELECT pg_temp.save_recipient('org', '11222333000181', NULL, 9::smallint)$$,
  '23505', NULL, 'one recipient per CNPJ in the org');

SELECT pg_temp.act_as('outsider');
SELECT is((SELECT count(*)::int FROM public.fiscal_recipients), 0,
  'recipients of another org stay hidden');
SELECT pg_temp.act_as('pro');
SELECT is((SELECT count(*)::int FROM public.fiscal_recipients), 0,
  'recipients stay hidden from who does not charge');

SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.save_unit_nfe_settings('org', 'unit-a', true, 'homologation', 1, 1)$$,
  'P0001', 'nfce_not_configured', 'NF-e needs the certificate and state registration');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfce_store_certificate('org', 'unit-a', 'UEZY', 'pass', '11222333000181', now() + interval '1 year');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT public.save_unit_nfce_settings('org', 'unit-a', false, 'homologation', '053456785',
  '1302603', 1, 1, NULL, NULL, '5102', '102', '49', '00', 0, 0, 0, '000', '000001', false);
SELECT pg_temp.act_as('pro');
SELECT throws_ok($$SELECT public.save_unit_nfe_settings('org', 'unit-a', true, 'homologation', 1, 1)$$,
  '42501', NULL, 'only who manages the unit configures NF-e');
SELECT pg_temp.act_as('owner');
SELECT lives_ok($$SELECT public.save_unit_nfe_settings('org', 'unit-a', true, 'homologation', 1, 1)$$,
  'the owner enables NF-e');
SELECT throws_ok($$SELECT public.set_nfe_contingency('org', 'unit-a', 'svc-an', 'curto')$$,
  '23514', NULL, 'contingency needs a reason of 15 characters or more');
SELECT lives_ok($$SELECT public.set_nfe_contingency('org', 'unit-a', 'svc-an', 'SEFAZ do Amazonas fora do ar')$$,
  'the owner turns on SVC contingency');

SELECT is(public.nfe_reserve('org', 'ord-1', (SELECT id FROM public.fiscal_recipients LIMIT 1), NULL) #>> '{contingency,type}',
  'svc-an', 'the reservation carries the contingency');
SELECT is((SELECT recipient ->> 'name' FROM public.nfe_documents WHERE order_id = 'ord-1'),
  'Cliente Ltda', 'the document keeps a snapshot of the recipient');
SELECT throws_ok($$SELECT public.nfe_begin_void('org', 'unit-a', 1, 1, 1)$$,
  'P0001', 'contingency_active', 'numbers are not voided in SVC');
SELECT public.set_nfe_contingency('org', 'unit-a', NULL, NULL);
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfe_finish('org', (SELECT id FROM public.nfe_documents WHERE order_id = 'ord-1'),
  'rejected', 225, 'Falha no schema', NULL, NULL, NULL, NULL);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is(public.nfe_reserve('org', 'ord-1', (SELECT id FROM public.fiscal_recipients LIMIT 1), NULL) ->> 'number',
  '1', 'a rejected attempt is retried with the same number');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfe_record_attempt('org', (SELECT id FROM public.nfe_documents WHERE order_id = 'ord-1'),
  repeat('1', 44), '<NFe/>', 3000, 1::smallint);
SELECT public.nfe_finish('org', (SELECT id FROM public.nfe_documents WHERE order_id = 'ord-1'),
  'authorized', 100, 'Autorizado', '113000000000001', now(), '<nfeProc/>', '<html/>');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.nfe_reserve('org', 'ord-1', (SELECT id FROM public.fiscal_recipients LIMIT 1), NULL)$$,
  '23505', 'already_issued', 'an order has one live NF-e of sale');
SELECT throws_ok($$SELECT public.nfe_begin_void('org', 'unit-a', 1, 1, 1)$$,
  '23505', 'number_in_use', 'an issued number cannot be voided');
SELECT is(public.nfe_begin_event('org', (SELECT id FROM public.nfe_documents WHERE number = 1)) ->> 'nextSequence',
  '1', 'the first correction letter takes sequence 1');
SELECT throws_ok($$SELECT xml FROM public.nfe_documents$$,
  '42501', NULL, 'the legal XML stays with the service');
SELECT is(public.nfe_reserve('org', 'ord-1', NULL, (SELECT id FROM public.nfe_documents WHERE number = 1)) ->> 'purpose',
  'return', 'a return of the authorized sale is reserved');
SELECT is((SELECT number FROM public.nfe_documents WHERE purpose = 'return'), 2,
  'the return takes the next number');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfe_finish_correction('org', (SELECT id FROM public.nfe_documents WHERE number = 1),
  1::smallint, 'Corrige o endereço do destinatário', '113000000000002', '<procEvento/>', 'owner');
SELECT public.nfe_finish_cancel('org', (SELECT id FROM public.nfe_documents WHERE number = 1),
  'Venda desfeita pelo cliente', '113000000000003', '<procEvento/>');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is((SELECT count(*)::int FROM public.nfe_events), 1, 'the correction letter is recorded');
SELECT is((SELECT status FROM public.nfe_documents WHERE number = 1), 'cancelled',
  'the cancellation is recorded');
SELECT throws_ok($$SELECT public.nfe_finish_cancel('org', 'x', 'motivo', NULL, NULL)$$,
  '42501', NULL, 'members cannot record a cancellation');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
