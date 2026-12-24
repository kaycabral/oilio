-- Burned numbers (20261229100000_fiscal_burned_numbers.sql): a number SEFAZ
-- refuses for good (cStat 206/539) is marked by the service and the next
-- reserve takes a fresh number; only the service role burns.
BEGIN;
SELECT plan(12);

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
   '[{"id":"i1","kind":"product","refId":"pomada","name":"Pomada","quantity":1,"unitPriceCents":3000}]', now(), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

CREATE FUNCTION pg_temp.recipient() RETURNS text LANGUAGE sql AS $$
  SELECT public.register_fiscal_customer('org', 'unit-a', '', NULL, '11222333000181',
    jsonb_build_object('postalCode', '01001000', 'state', 'SP', 'city', 'São Paulo',
      'neighborhood', 'Centro', 'street', 'Rua B', 'number', '10', 'complement', NULL),
    'Cliente Ltda', 1::smallint, '110042490114')
$$;

SET LOCAL ROLE service_role;
SELECT public.nfce_store_certificate('org', 'unit-a', 'UEZY', 'pass', '11222333000181', now() + interval '1 year');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT public.save_unit_nfce_settings('org', 'unit-a', true, '053456785',
  '1302603', 1, 3, NULL, NULL, '5102', '102', '49', '00', 0, 0, 0, '000', '000001', false);
SELECT public.save_unit_nfe_settings('org', 'unit-a', true, 1, 3);
SELECT is((public.nfce_reserve('org', 'ord-1', NULL) ->> 'number')::int, 3,
  'the NFC-e takes the configured next number');
SELECT throws_ok($$SELECT public.nfce_burn_number('org', (SELECT id FROM public.fiscal_documents WHERE org_id = 'org'))$$,
  '42501', NULL, 'members cannot burn a number');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfce_finish('org', (SELECT id FROM public.fiscal_documents WHERE org_id = 'org'), 'rejected', 206,
  'NF-e já está inutilizada na Base de dados da SEFAZ', NULL, NULL, NULL, NULL);
SELECT public.nfce_burn_number('org', (SELECT id FROM public.fiscal_documents WHERE org_id = 'org'));
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT isnt((SELECT number_burned_at FROM public.fiscal_documents WHERE org_id = 'org' AND number = 3), NULL,
  'members see that number 3 was burned');
SELECT is((public.nfce_reserve('org', 'ord-1', NULL) ->> 'number')::int, 4,
  'after a burned number the retry reserves the next one');
SELECT is((SELECT count(*)::int FROM public.fiscal_documents WHERE order_id = 'ord-1'), 2,
  'the burned attempt stays on record next to the new one');
SELECT is((SELECT status FROM public.fiscal_documents WHERE org_id = 'org' AND number = 3), 'rejected',
  'the burned document stays rejected');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfce_finish('org', (SELECT id FROM public.fiscal_documents WHERE org_id = 'org' AND number = 4),
  'rejected', 225, 'Falha no Schema', NULL, NULL, NULL, NULL);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is((public.nfce_reserve('org', 'ord-1', NULL) ->> 'number')::int, 4,
  'any other rejection still retries with the same number');
SELECT is((public.nfe_reserve('org', 'ord-1', p_returns_document_id => NULL,
  p_customer_id => pg_temp.recipient()) ->> 'number')::int, 3,
  'the NF-e takes its own next number');
SELECT throws_ok($$SELECT public.nfe_burn_number('org', (SELECT id FROM public.nfe_documents WHERE org_id = 'org'))$$,
  '42501', NULL, 'members cannot burn an NF-e number');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfe_finish('org', (SELECT id FROM public.nfe_documents WHERE org_id = 'org'), 'rejected', 539,
  'Duplicidade de NF-e com diferença na Chave de Acesso', NULL, NULL, NULL, NULL);
SELECT public.nfe_burn_number('org', (SELECT id FROM public.nfe_documents WHERE org_id = 'org'));
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is((public.nfe_reserve('org', 'ord-1', p_returns_document_id => NULL,
  p_customer_id => pg_temp.recipient()) ->> 'number')::int, 4,
  'after a burned NF-e number the retry reserves the next one');
SELECT isnt((SELECT number_burned_at FROM public.nfe_documents WHERE org_id = 'org' AND number = 3), NULL,
  'members see the burned NF-e number');
SELECT pg_temp.act_as('outsider');
SELECT is((SELECT count(*)::int FROM public.fiscal_documents) + (SELECT count(*)::int FROM public.nfe_documents), 0,
  'other orgs see none of it');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
