-- Derived taxation is the only path (20270123100000_derived_taxation_only.sql):
-- the reservation derives the taxation from the regime, the UF and the ST list,
-- takes NCM/CEST/tax unit from the base and records what it used on the
-- document; outside the Simples the unit tells its normal regime once.
BEGIN;
SELECT plan(33);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('clerk', 'c@t', 'Clerk', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org', 'org_clerk', 'clerk', 'receptionist', 'active', now(), private.default_permissions('receptionist'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Loja', 'loja', 'America/Rio_Branco', 'fixed', 'company',
   '{"postalCode":"69900000","state":"AC","city":"Rio Branco","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now()),
  ('org', 'unit-b', 'Matriz', 'matriz', 'America/Rio_Branco', 'fixed', 'company',
   '{"postalCode":"69900000","state":"AC","city":"Rio Branco","neighborhood":"Centro","street":"Rua B","number":"2","complement":null}',
   '{}', '{"taxId":"11222333000262","companyProfile":{"taxRegime":"other"}}', now(), now());
INSERT INTO public.fiscal_st_rules (uf, segment, cest, ncm_prefixes, description, valid_from, valid_to, source_url, reviewed_on) VALUES
  ('AC', '10', '1000100', '{32081010}', 'Tintas', '2020-01-01', NULL, 'https://example.test', '2026-12-25'),
  ('AC', '10', '1000200', '{3209}', 'Vernizes', '2020-01-01', NULL, 'https://example.test', '2026-12-25'),
  ('AC', '10', '1000300', '{3209}', 'Esmaltes', '2020-01-01', NULL, 'https://example.test', '2026-12-25'),
  ('AC', '10', '1006200', '{73269090}', 'Abracadeiras', '2020-01-01', NULL, 'https://example.test', '2026-12-25'),
  ('AC', '10', '1000600', '{39173}', 'Tubos e mangueiras', '2020-01-01', NULL, 'https://example.test', '2026-12-25'),
  ('AC', '10', '1001000', '{3919}', 'Fitas veda rosca', '2020-01-01', NULL, 'https://example.test', '2026-12-25'),
  ('AC', '10', '1001100', '{3919}', 'Fitas isolantes', '2020-01-01', NULL, 'https://example.test', '2026-12-25'),
  ('AC', '28', '2800100', '{3304}', 'Porta a porta', '2020-01-01', NULL, 'https://example.test', '2026-12-25');
INSERT INTO public.products (gtin14, name, ncm, cest, utrib, source) VALUES
  ('07891234567895', 'Tinta acrilica 18L', '32081010', '1000100', 'L', 'official');
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, sku, unit_id, public_visible, gtin14, ncm, cest, fiscal, created_at, updated_at) VALUES
  ('org', 'tinta', 'product', 'Tinta', 30000, 'visible', true, 'T', 'unit-a', false, '07891234567895', '84713012', NULL,
   '{"cfop":"5102","icms":{"code":"102"},"origin":"1","taxUnit":{"unit":"GL","factor":5}}', now(), now()),
  ('org', 'caneca', 'product', 'Caneca da loja', 2000, 'visible', true, 'C', 'unit-a', false, NULL, '69120000', '2100100',
   '{"cfop":"5405","icms":{"code":"500"}}', now(), now()),
  ('org', 'verniz', 'product', 'Verniz', 5000, 'visible', true, 'V', 'unit-a', false, NULL, '32091000', NULL, NULL, now(), now());
INSERT INTO public.orders (org_id, id, unit_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org', 'ord-off', 'unit-a', 'closed', now(), 'pix', 0, 32000, 32000,
   '[{"id":"i1","kind":"product","refId":"tinta","name":"Tinta","quantity":1,"unitPriceCents":30000},{"id":"i2","kind":"product","refId":"caneca","name":"Caneca da loja","quantity":1,"unitPriceCents":2000}]', now(), now()),
  ('org', 'ord-on', 'unit-a', 'closed', now(), 'pix', 0, 32000, 32000,
   '[{"id":"i1","kind":"product","refId":"tinta","name":"Tinta","quantity":1,"unitPriceCents":30000},{"id":"i2","kind":"product","refId":"caneca","name":"Caneca da loja","quantity":1,"unitPriceCents":2000}]', now(), now()),
  ('org', 'ord-verniz', 'unit-a', 'closed', now(), 'pix', 0, 5000, 5000,
   '[{"id":"i1","kind":"product","refId":"verniz","name":"Verniz","quantity":1,"unitPriceCents":5000}]', now(), now());
INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org', 'unit-a');

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SELECT is(private.resolve_st('AC', '84713012', NULL, '2026-12-25'), '{"kind":"normal","warning":null}'::jsonb,
  'off the list is normal');
SELECT is(private.resolve_st('AC', '33041000', NULL, '2026-12-25'), '{"kind":"normal","warning":null}'::jsonb,
  'channel segments do not count');
SELECT is(private.resolve_st('AC', '32081010', NULL, '2026-12-25'),
  '{"kind":"normal","warning":null}'::jsonb, 'a listed NCM without CEST is normal');
SELECT is(private.resolve_st('AC', '32091000', '1000300', '2026-12-25'),
  '{"kind":"st","cest":"1000300"}'::jsonb, 'a CEST listed for the NCM is ST');
SELECT is(private.resolve_st('AC', '32091000', '1000100', '2026-12-25'),
  '{"kind":"normal","warning":"cest_not_listed"}'::jsonb, 'a CEST off the NCM list is normal and warned');
SELECT is(private.derive_item_taxation('simples_nacional', NULL, 'AC', 19, '2026-12-25', NULL, NULL, NULL,
  '73269090', NULL, NULL) - 'fiscal' - 'sources',
  '{"ok":true,"ncm":"73269090","cest":null,"st":false,"warning":null}'::jsonb,
  'a wall bracket under 7326.90.90 is not forced into the clamps CEST');
SELECT is(private.derive_item_taxation('simples_nacional', NULL, 'AC', 19, '2026-12-25', NULL, NULL, NULL,
  '39173290', NULL, NULL) - 'fiscal' - 'sources',
  '{"ok":true,"ncm":"39173290","cest":null,"st":false,"warning":null}'::jsonb,
  'a gas hose under 3917.32.90 is not forced into a CEST');
SELECT is(private.derive_item_taxation('simples_nacional', NULL, 'AC', 19, '2026-12-25', NULL, NULL, NULL,
  '39191090', NULL, NULL) #>> '{fiscal,cfop}', '5102',
  'a double-sided tape under 3919.10.90 is normal, not blocked');
SELECT is(private.derive_item_taxation('other', NULL, 'AC', 19, '2026-12-25', NULL, NULL, NULL,
  '84713012', NULL, NULL) ->> 'error', 'normal_regime_required', 'the normal regime must be told');
SELECT is(private.derive_item_taxation('other', 'presumido', 'AC', 19, '2026-12-25', NULL, NULL, NULL,
  '84713012', NULL, '{"origin":"2"}') -> 'fiscal',
  '{"origin":"2","cfop":"5102","icms":{"code":"00","rate":19},"pisCofins":{"cst":"01","pisRate":0.65,"cofinsRate":3},"ibsCbs":{"cst":"000","classification":"000001"}}'::jsonb,
  'Lucro Presumido: CST 00 at the internal rate and cumulative PIS/COFINS');
SELECT is(private.derive_item_taxation('other', 'real', 'AC', 19, '2026-12-25', NULL, NULL, NULL,
  '32081010', NULL, NULL) -> 'fiscal' -> 'pisCofins',
  '{"cst":"01","pisRate":1.65,"cofinsRate":7.6}'::jsonb, 'Lucro Real: non-cumulative PIS/COFINS');
SELECT is(private.derive_item_taxation('other', 'real', 'AC', 19, '2026-12-25', NULL, NULL, NULL,
  '32081010', '10.001.00', NULL) -> 'fiscal' ->> 'cfop', '5405', 'an ST item goes out as 5405');
SELECT is(private.derive_item_taxation('mei', NULL, 'AC', 19, '2026-12-25', NULL, NULL, NULL,
  '1', NULL, NULL) ->> 'error', 'product_without_ncm', 'no NCM, no derivation');
SELECT is(private.derive_item_taxation('mei', NULL, 'AC', 19, '2026-12-25', NULL, NULL, NULL,
  '32081010', '1000100', NULL) -> 'sources', '{"ncm":"store","cest":"store","taxation":"rule"}'::jsonb,
  'each field says where it came from');

SET LOCAL ROLE service_role;
SELECT public.nfce_store_certificate('org', 'unit-a', 'UEZY', 'pass', '11222333000181', now() + interval '1 year');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT public.save_unit_nfce_settings('org', 'unit-a', true,
  '0100000000110', '1200401', 1, 1, NULL, NULL, false);
SELECT hasnt_column('public', 'unit_nfce_settings', 'derived_taxation', 'there is no switch');
SELECT hasnt_function('public', 'set_unit_derived_taxation', 'nor its RPC');
SELECT hasnt_column('public', 'unit_nfce_settings', 'normal_regime', 'the regime left the NFC-e settings');
SELECT is((public.nfce_reserve('org', 'ord-off', NULL) #> '{order,items,0,fiscal,cfop}')::text,
  '"5405"', 'the stored taxation gives way to the rule');
SELECT is((public.nfce_reserve('org', 'ord-on', NULL) #> '{order,items,0}') - '{totalCents,measureUnit,unitPriceCents,quantity,refId,name,sku,code,kind}'::text[],
  '{"gtin14":"07891234567895","ncm":"32081010","cest":"1000100","fiscal":{"origin":"1","cfop":"5405","icms":{"code":"500"},"pisCofins":{"cst":"49"},"ibsCbs":{"cst":"000","classification":"000001"},"taxUnit":{"unit":"L","factor":5}}}'::jsonb,
  'on: a base item takes NCM/CEST/unit from the base and the rule taxation');
SELECT is(public.nfce_reserve('org', 'ord-on', NULL) #> '{order,items,1,fiscal}',
  '{"origin":"0","cfop":"5102","icms":{"code":"102"},"pisCofins":{"cst":"49"},"ibsCbs":{"cst":"000","classification":"000001"}}'::jsonb,
  'on: a store item keeps its NCM and the stored ST code gives way to the rule');
SELECT is((SELECT taxation #> '{items,0,sources}' FROM public.fiscal_documents WHERE order_id = 'ord-on'),
  '{"ncm":"base","cest":"base","taxation":"rule"}'::jsonb, 'on: the document records what was used');
SELECT is((SELECT taxation ->> 'ruleVersion' FROM public.fiscal_documents WHERE order_id = 'ord-on'),
  '2026-12-26', 'with the rule version');
SELECT is((SELECT (taxation #> '{items,0}') - 'fiscal' - 'sources' FROM public.fiscal_documents WHERE order_id = 'ord-on'),
  '{"index":0,"ncm":"32081010","cest":"1000100","st":true,"warning":null}'::jsonb,
  'on: the base CEST makes the item ST');
SELECT is((SELECT taxation #>> '{items,1,warning}' FROM public.fiscal_documents WHERE order_id = 'ord-on'),
  'cest_not_listed', 'on: a store CEST off the list is recorded as a warning');
SELECT is(public.nfce_reserve('org', 'ord-verniz', NULL) #>> '{order,items,0,fiscal,cfop}', '5102',
  'on: a listed NCM without CEST goes out normal instead of blocking');

SELECT lives_ok($$SELECT public.set_unit_normal_regime('org', 'unit-b', 'real')$$,
  'a unit without NFC-e settings keeps the regime too');
SELECT is((SELECT normal_regime FROM public.units WHERE id = 'unit-b'), 'real', 'on the unit itself');
SELECT throws_ok($$SELECT public.set_unit_normal_regime('org', 'unit-x', 'real')$$,
  'P0002', NULL, 'an unknown unit is refused');
SELECT throws_ok($$SELECT public.set_unit_normal_regime('org', 'unit-a', 'x')$$,
  '22023', NULL, 'only Lucro Presumido or Real');
SELECT pg_temp.act_as('clerk');
SELECT throws_ok($$SELECT public.set_unit_normal_regime('org', 'unit-a', 'real')$$,
  '42501', NULL, 'only who configures the unit tells the regime');
RESET ROLE;
UPDATE public.units SET fiscal = jsonb_set(fiscal, '{companyProfile,taxRegime}', '"other"') WHERE id = 'unit-a';
UPDATE public.fiscal_documents SET status = 'rejected' WHERE order_id = 'ord-verniz';
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.nfce_reserve('org', 'ord-verniz', NULL)$$,
  'P0001', 'normal_regime_required', 'outside the Simples, issuing waits for the regime');
SELECT lives_ok($$SELECT public.set_unit_normal_regime('org', 'unit-a', 'presumido')$$,
  'the owner tells the regime');
SELECT is(public.nfce_reserve('org', 'ord-verniz', NULL) #> '{order,items,0,fiscal,icms}',
  '{"code":"00","rate":19}'::jsonb, 'then the rule derives the normal regime taxation');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
