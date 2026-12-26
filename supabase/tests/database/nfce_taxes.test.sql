-- NFC-e taxes and voiding (20261218100000_nfce_taxes.sql): per-product fiscal
-- shape, regular-regime defaults reach the reservation, and only unused
-- numbers below the counter can be voided.
BEGIN;
SELECT plan(13);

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
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"other"}}', now(), now());

SELECT throws_ok($$INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, sku, unit_id, public_visible, ncm, fiscal, created_at, updated_at)
  VALUES ('org', 'bad', 'product', 'Bad', 100, 'visible', true, 'B', 'unit-a', false, '25232910', '{"cfop":"51"}', now(), now())$$,
  '23514', NULL, 'a malformed CFOP is refused');
SELECT throws_ok($$INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, sku, unit_id, public_visible, ncm, fiscal, created_at, updated_at)
  VALUES ('org', 'bad2', 'product', 'Bad', 100, 'visible', true, 'B', 'unit-a', false, '25232910', '{"ibsCbs":{"classification":"1"}}', now(), now())$$,
  '23514', NULL, 'a malformed cClassTrib is refused');
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, sku, unit_id, public_visible, ncm, cest, fiscal, created_at, updated_at) VALUES
  ('org', 'cimento', 'product', 'Cimento', 3990, 'visible', true, 'CIM', 'unit-a', false, '25232910', '0500100',
   '{"origin":"0","cfop":"5405","icms":{"code":"60"},"pisCofins":{"cst":"01","pisRate":0.65,"cofinsRate":3},"ibsCbs":{"cst":"000","classification":"000001"}}', now(), now());
INSERT INTO public.orders (org_id, id, unit_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org', 'ord-1', 'unit-a', 'closed', now(), 'pix', 0, 3990, 3990,
   '[{"id":"i1","kind":"product","refId":"cimento","name":"Cimento","quantity":1,"unitPriceCents":3990}]', now(), now());
INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org', 'unit-a');

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SET LOCAL ROLE service_role;
SELECT public.nfce_store_certificate('org', 'unit-a', 'UEZY', 'pass', '11222333000181', now() + interval '1 year');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.save_unit_nfce_settings('org', 'unit-a', true, 
  '053456789', '1302603', 1, 1, NULL, NULL, '5102', '102', '01', '30', 18, 0.65, 3, '000', '000001', false)$$,
  '23514', NULL, 'an unknown ICMS CST is refused');
SELECT lives_ok($$SELECT public.save_unit_nfce_settings('org', 'unit-a', true, 
  '053456789', '1302603', 1, 1, NULL, NULL, '5102', '102', '01', '00', 20, 1.65, 7.6, '000', '000001', false)$$,
  'the owner saves regular-regime defaults');
SELECT public.set_unit_normal_regime('org', 'unit-a', 'presumido');

SELECT is(public.nfce_reserve('org', 'ord-1', NULL) #>> '{settings,defaultIcmsRate}', '20.0000',
  'the reservation carries the regular-regime defaults');
SELECT is(public.nfce_reserve('org', 'ord-1', NULL) #>> '{order,items,0,fiscal,icms,code}', '60',
  'and each product the taxation derived by the rule');

SELECT throws_ok($$SELECT public.nfce_begin_void('org', 'unit-a', 1, 2, 5)$$,
  'P0001', 'number_not_reached', 'numbers not reached yet cannot be voided');
SELECT throws_ok($$SELECT public.nfce_begin_void('org', 'unit-a', 1, 1, 1)$$,
  '23505', 'number_in_use', 'a number held by a document cannot be voided');
SELECT throws_ok($$SELECT public.nfce_begin_void('org', 'unit-a', 1, 3, 2)$$,
  '22023', 'invalid_range', 'the range must be ordered');
SELECT is(public.nfce_begin_void('org', 'unit-a', 2, 10, 12) ->> 'cnpj', '11222333000181',
  'another series can be voided and the request gets the CNPJ');

SELECT pg_temp.act_as('clerk');
SELECT throws_ok($$SELECT public.nfce_begin_void('org', 'unit-a', 2, 10, 12)$$,
  '42501', NULL, 'only who manages the unit voids numbers');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.nfce_finish_void('org', 'unit-a', 'homologation', 2, 10, 12,
  'Numeracao pulada por falha', '113260000000009', '<procInutNFe/>', 'owner');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is((SELECT protocol FROM public.fiscal_number_voids), '113260000000009',
  'members read the voided range');
SELECT throws_ok($$SELECT xml FROM public.fiscal_number_voids$$,
  '42501', NULL, 'the legal XML stays with the service');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
