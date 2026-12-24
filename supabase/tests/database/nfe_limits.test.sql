-- NF-e limits (20261222100000_nfe_limits.sql): DIFAL rates per state (org
-- overrides closed in 20270101600000), partial returns capped by what was sold, stock back on return,
-- customer edits without touching issued snapshots, and
-- the warning flag on an offline-contingency NFC-e rejected on transmission.
BEGIN;
SELECT plan(15);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('pro', 'p@t', 'Pro', true, true, now(), now(), now());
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
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_id, public_visible, sku, unit_stock, measure_unit, ncm, created_at, updated_at) VALUES
  ('org', 'pomada', 'product', 'Pomada', 3000, 'visible', true, 'unit-a', false, 'POM', '{"unit-a": 10}', 'un', '33059000', now(), now());
INSERT INTO public.orders (org_id, id, unit_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org', 'ord-1', 'unit-a', 'closed', now(), 'pix', 0, 9000, 9000,
   '[{"id":"i1","kind":"product","refId":"pomada","name":"Pomada","quantity":3,"unitPriceCents":3000}]', now(), now()),
  ('org', 'ord-2', 'unit-a', 'closed', now(), 'pix', 0, 3000, 3000,
   '[{"id":"i1","kind":"product","refId":"pomada","name":"Pomada","quantity":1,"unitPriceCents":3000}]', now(), now());
INSERT INTO public.fiscal_documents (org_id, unit_id, order_id, environment, series, number, status, emission_type, access_key, xml, contingency_since) VALUES
  ('org', 'unit-a', 'ord-2', 'homologation', 1, 50, 'contingency', 9, repeat('2', 44), '<NFe/>', now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

CREATE FUNCTION pg_temp.customer() RETURNS text LANGUAGE sql AS $$
  SELECT c.id FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = 'org' AND u.tax_identity ->> 'taxId' = '52998224725'
$$;

CREATE FUNCTION pg_temp.sale() RETURNS text LANGUAGE sql AS $$
  SELECT id FROM public.nfe_documents WHERE purpose = 'sale' AND status = 'authorized'
$$;

CREATE FUNCTION pg_temp.authorize(p_id text, p_key text) RETURNS void LANGUAGE sql AS $$
  SELECT public.nfe_record_attempt('org', p_id, p_key, '<NFe/>', 3000, 1::smallint);
  SELECT public.nfe_finish('org', p_id, 'authorized', 100, 'Autorizado', '113000000000001', now(),
    '<nfeProc/>', '<html/>');
$$;

SET LOCAL ROLE service_role;
SELECT public.nfce_store_certificate('org', 'unit-a', 'UEZY', 'pass', '11222333000181', now() + interval '1 year');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT public.save_unit_nfce_settings('org', 'unit-a', false, '053456785',
  '1302603', 1, 51, NULL, NULL, '5102', '102', '49', '00', 0, 0, 0, '000', '000001', false);
SELECT public.save_unit_nfe_settings('org', 'unit-a', true, 1, 1);
SELECT public.register_fiscal_customer('org', 'unit-a', 'Maria Silva', NULL, '52998224725',
  jsonb_build_object('postalCode', '01001000', 'state', 'SP', 'city', 'São Paulo',
    'neighborhood', 'Centro', 'street', 'Rua B', 'number', '10', 'complement', NULL));

SELECT is((SELECT count(*)::int FROM public.difal_state_rates), 27,
  'every state has a default DIFAL rate');
SELECT is((public.nfe_reserve('org', 'ord-1', p_returns_document_id => NULL,
  p_customer_id => pg_temp.customer()) #>> '{difal,internalRate}')::numeric, 18::numeric,
  'the reservation brings the default internal rate of the destination');

SELECT throws_ok($$SELECT public.save_org_difal_rate('org', 'SP', 19, 0)$$,
  '42501', NULL, 'DIFAL rates are maintained data: no org overrides them');
SELECT throws_ok($$SELECT public.reset_org_difal_rate('org', 'SP')$$,
  '42501', NULL, 'nor resets them');
SELECT is((public.nfe_reserve('org', 'ord-1', p_returns_document_id => NULL,
  p_customer_id => pg_temp.customer()) #>> '{difal,fcpRate}')::numeric, 0::numeric,
  'the reservation keeps the maintained FCP of the destination');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT pg_temp.authorize((SELECT id FROM public.nfe_documents WHERE purpose = 'sale'), repeat('1', 44));
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT public.update_customer('org', pg_temp.customer(), 'Maria Souza', '');
SELECT is((SELECT recipient ->> 'name' FROM public.nfe_documents WHERE id = pg_temp.sale()),
  'Maria Silva', 'editing the recipient keeps the snapshot of issued notes');

SELECT throws_ok($$SELECT public.nfe_reserve('org', 'ord-1', p_returns_document_id => pg_temp.sale(),
  p_return_items => '[{"index":1,"quantity":1}]')$$,
  '22023', 'invalid_return_items', 'only sold products can be returned');
SELECT throws_ok($$SELECT public.nfe_reserve('org', 'ord-1', p_returns_document_id => pg_temp.sale(),
  p_return_items => '[{"index":0,"quantity":4}]')$$,
  '23514', 'return_exceeds_sold', 'a return cannot exceed what was sold');
SELECT is(public.nfe_reserve('org', 'ord-1', p_returns_document_id => pg_temp.sale(),
  p_return_items => '[{"index":0,"quantity":1}]') #>> '{order,items,0,quantity}',
  '1', 'a partial return carries only the returned quantity');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT pg_temp.authorize((SELECT id FROM public.nfe_documents WHERE purpose = 'return'), repeat('3', 44));
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is((SELECT (unit_stock ->> 'unit-a')::numeric FROM public.catalog_items WHERE id = 'pomada'), 11::numeric,
  'an authorized return puts only the returned quantity back in stock');
SELECT throws_ok($$SELECT public.nfe_reserve('org', 'ord-1', p_returns_document_id => pg_temp.sale(),
  p_return_items => '[{"index":0,"quantity":3}]')$$,
  '23514', 'return_exceeds_sold', 'returns add up against what was sold');
SELECT is(public.nfe_reserve('org', 'ord-1', p_returns_document_id => pg_temp.sale(),
  p_return_items => NULL) #>> '{order,items,0,quantity}',
  '2', 'a full return takes what is left');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT pg_temp.authorize((SELECT id FROM public.nfe_documents WHERE purpose = 'return' AND status = 'pending'), repeat('4', 44));
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.nfe_reserve('org', 'ord-1', p_returns_document_id => pg_temp.sale(),
  p_return_items => NULL)$$,
  'P0001', 'nothing_to_return', 'nothing is left to return');

RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfce_finish('org', (SELECT id FROM public.fiscal_documents WHERE number = 50),
  'rejected', 539, 'Duplicidade', NULL, NULL, NULL, NULL);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT isnt((SELECT contingency_rejected_at FROM public.fiscal_documents WHERE number = 50), NULL,
  'a contingency NFC-e rejected on transmission is flagged');
RESET ROLE;

SET LOCAL ROLE service_role;
UPDATE public.fiscal_documents SET status = 'pending', access_key = repeat('2', 44) WHERE number = 50;
SELECT public.nfce_finish('org', (SELECT id FROM public.fiscal_documents WHERE number = 50),
  'authorized', 100, 'Autorizado', '113000000000009', now(), '<nfeProc/>', '<html/>');
SELECT is((SELECT contingency_rejected_at FROM public.fiscal_documents WHERE number = 50), NULL,
  'the flag clears once the NFC-e is authorized');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
