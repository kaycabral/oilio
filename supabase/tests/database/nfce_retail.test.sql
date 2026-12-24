-- Retail NFC-e (20261221100000_nfce_retail.sql): taxable unit shape, retail
-- settings, offline contingency and the retry queue.
BEGIN;
SELECT plan(19);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('clerk', 'c@t', 'Clerk', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org', 'org_clerk', 'clerk', 'receptionist', 'active', now(), private.default_permissions('receptionist'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Loja', 'loja', 'America/Manaus', 'fixed', 'company',
   '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now());

SELECT throws_ok($$INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, sku, unit_id, public_visible, ncm, fiscal, created_at, updated_at)
  VALUES ('org', 'bad', 'product', 'Bad', 100, 'visible', true, 'B', 'unit-a', false, '25232910', '{"taxUnit":{"unit":"UN","factor":0}}', now(), now())$$,
  '23514', NULL, 'a taxable unit needs a positive factor');
SELECT lives_ok($$INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, sku, unit_id, public_visible, ncm, fiscal, created_at, updated_at)
  VALUES ('org', 'caixa', 'product', 'Caixa', 1200, 'visible', true, 'CX', 'unit-a', false, '22011000', '{"taxUnit":{"unit":"UN","factor":12}}', now(), now())$$,
  'a box taxed per unit is accepted');
INSERT INTO public.orders (org_id, id, unit_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org', 'ord-1', 'unit-a', 'closed', now(), 'pix', 0, 1200, 1200,
   '[{"id":"i1","kind":"product","refId":"caixa","name":"Caixa","quantity":1,"unitPriceCents":1200}]', now(), now()),
  ('org', 'ord-2', 'unit-a', 'closed', now(), 'pix', 0, 1200, 1200,
   '[{"id":"i1","kind":"product","refId":"caixa","name":"Caixa","quantity":1,"unitPriceCents":1200}]', now(), now());
INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org', 'unit-a');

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
SELECT throws_ok($$SELECT public.save_unit_nfce_retail('org', 'unit-a', 20000, 5::smallint, 'price', true, false)$$,
  'P0001', 'csc_required', 'offline contingency needs the CSC for its QR Code');
SELECT lives_ok($$SELECT public.save_unit_nfce_retail('org', 'unit-a', 20000, 6::smallint, 'weight', false, false)$$,
  'the owner saves the retail settings');
SELECT is((SELECT scale_code_length::int FROM public.unit_nfce_settings), 6,
  'members read the scale layout');
SELECT is(public.nfce_reserve('org', 'ord-1', NULL) #>> '{settings,buyerIdThresholdCents}', '20000',
  'the reservation carries the identification threshold');
SELECT is(public.nfce_reserve('org', 'ord-1', '529.982.247-25') ->> 'buyerTaxId', '52998224725',
  'a retry that never reached SEFAZ takes the buyer typed now');
SELECT is((SELECT count(*)::int FROM public.fiscal_documents WHERE order_id = 'ord-1'), 1,
  'and keeps its reserved number');

SELECT pg_temp.act_as('clerk');
SELECT throws_ok($$SELECT public.save_unit_nfce_retail('org', 'unit-a', 0, 5::smallint, 'price', false, false)$$,
  '42501', NULL, 'only who manages the unit changes retail settings');
SELECT throws_ok($$SELECT * FROM public.nfce_retry_take(10)$$,
  '42501', NULL, 'the queue belongs to the service');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfce_record_attempt('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-1'),
  '13261211222333000181650010000000011000000011', '<NFe/>', 1200);
SELECT public.nfce_enter_contingency('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-1'),
  '13261211222333000181650010000000019000000019', '<NFe tpEmis="9"/>', 1200, now(), '<html/>');
SELECT is((SELECT status || ':' || original_access_key FROM public.fiscal_documents WHERE order_id = 'ord-1'),
  'contingency:13261211222333000181650010000000011000000011',
  'the invoice enters contingency keeping the original key');
SELECT is((SELECT count(*)::int FROM public.nfce_retry_take(10)), 0,
  'a fresh contingency waits for its first retry');
UPDATE public.fiscal_documents SET next_retry_at = now() - interval '1 second' WHERE order_id = 'ord-1';
SELECT is((SELECT x ->> 'accessKey' FROM public.nfce_retry_take(10) x),
  '13261211222333000181650010000000019000000019', 'a due contingency is claimed');
SELECT is((SELECT count(*)::int FROM public.nfce_retry_take(10)), 0,
  'and is not claimed again before its backoff');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.nfce_reserve('org', 'ord-1', NULL)$$,
  '23505', 'already_issued', 'an order in contingency is already invoiced');
SELECT is(public.nfce_begin_retransmit('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-1')) ->> 'xml',
  '<NFe tpEmis="9"/>', 'the cashier can transmit it now');
SELECT public.nfce_reserve('org', 'ord-2', NULL);
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfce_finish('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-1'),
  'authorized', 100, 'Autorizado', '113260000000001', now(), '<nfeProc/>', NULL);
SELECT is((SELECT status || ':' || coalesce(danfe_html, '') FROM public.fiscal_documents WHERE order_id = 'ord-1'),
  'authorized:<html/>', 'the transmitted invoice is authorized and keeps its DANFCE');
SELECT public.nfce_record_attempt('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-2'),
  '13261211222333000181650010000000021000000021', '<NFe/>', 1200);
SELECT public.nfce_schedule_recovery('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-2'));
SELECT isnt((SELECT next_retry_at FROM public.fiscal_documents WHERE order_id = 'ord-2'), NULL,
  'a lost answer is queued for recovery');
SELECT throws_ok($$SELECT public.nfce_restore_original('org', (SELECT id FROM public.fiscal_documents WHERE order_id = 'ord-2'))$$,
  'P0001', 'document_not_in_contingency', 'only a contingency goes back to its original attempt');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
