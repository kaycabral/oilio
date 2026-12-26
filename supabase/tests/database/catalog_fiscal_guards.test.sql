-- Catalog fiscal guards (20270117100000_catalog_fiscal_guards.sql): NCM
-- required once the org invoices goods; since 20270124100000_drop_stored_taxation.sql
-- the catalog keeps no CFOP/CST/CSOSN, only identification.
-- Since 20270118100000_ncm_guard_active_only.sql only active products need it.
BEGIN;
SELECT plan(16);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-g', 'o@g', 'Owner', true, false, now(), now()),
  ('desk-g', 'd@g', 'Desk', true, false, now(), now()),
  ('owner-free', 'o@free', 'Other', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-g', 'org-g', 'Org G', 'org-g', 'barbershop', 'owner-g', '{}', now(), now()),
  ('org-free', 'org-free', 'Org Free', 'org-free', 'barbershop', 'owner-free', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, role_id, status, joined_at, permissions, updated_at) VALUES
  ('org-g', 'org-g_owner-g', 'owner-g', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now()),
  ('org-g', 'org-g_desk-g', 'desk-g', 'receptionist', NULL, 'active', now(), private.default_permissions('receptionist'), now()),
  ('org-free', 'org-free_owner-free', 'owner-free', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, mobile, created_at, updated_at) VALUES
  ('org-g', 'unit-g', 'C', 'c', 'America/Manaus', 'appointment', 'informal', '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', true, '5592987654321', now(), now()),
  ('org-free', 'unit-free', 'O', 'o', 'America/Manaus', 'appointment', 'informal', '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', true, '5592987654321', now(), now());

ALTER TABLE public.unit_nfce_settings DROP CONSTRAINT unit_nfce_settings_enabled_complete;
INSERT INTO public.unit_nfce_settings (org_id, unit_id, enabled) VALUES ('org-g', 'unit-g', true);
INSERT INTO public.products (gtin14, name, source, name_score, ncm) VALUES ('07899000000048', 'Known', 'external', 90, '33051000');

INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, gtin14, fiscal, created_at, updated_at)
  VALUES ('org-free', 'unit-free', 'c1', 'product', 'X', 100, 'visible', true, false, '33051000', NULL,
    '{"cfop":"5405","icms":{"code":"500"},"pisCofins":{"cst":"49"},"ibsCbs":{"cst":"000"},"difal":{"fcpRate":2},"origin":"1"}', now(), now());
SELECT is((SELECT fiscal FROM public.catalog_items WHERE id = 'c1'), '{"origin":"1"}'::jsonb,
  'stored taxation codes are dropped on insert, the origin stays');
INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, gtin14, fiscal, created_at, updated_at)
  VALUES ('org-free', 'unit-free', 'c2', 'product', 'X', 100, 'visible', true, false, '33051000', NULL, '{"cfop":"5102"}', now(), now());
SELECT is((SELECT fiscal FROM public.catalog_items WHERE id = 'c2'), NULL, 'a fiscal with only codes becomes empty');
UPDATE public.catalog_items SET fiscal = '{"icms":{"code":"102"},"taxUnit":{"unit":"CX","factor":12}}' WHERE id = 'c2';
SELECT is((SELECT fiscal FROM public.catalog_items WHERE id = 'c2'), '{"taxUnit":{"unit":"CX","factor":12}}'::jsonb,
  'and on update, keeping the tax unit');
SELECT throws_ok($$ INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, gtin14, fiscal, created_at, updated_at)
  VALUES ('org-free', 'unit-free', 'c3', 'product', 'X', 100, 'visible', true, false, '33051000', NULL, '{"origin":"9"}', now(), now()) $$,
  '23514', NULL, 'an unknown origin is refused');
SELECT hasnt_column('public', 'unit_nfce_settings', 'default_cfop', 'the unit keeps no tax defaults');

SELECT lives_ok($$ INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, gtin14, fiscal, created_at, updated_at)
  VALUES ('org-free', 'unit-free', 'n1', 'product', 'X', 100, 'visible', true, false, NULL, NULL, NULL, now(), now()) $$,
  'an org that does not invoice goods stores a product without NCM');
SELECT throws_ok($$ INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, gtin14, fiscal, created_at, updated_at)
  VALUES ('org-g', 'unit-g', 'n2', 'product', 'X', 100, 'visible', true, false, NULL, NULL, NULL, now(), now()) $$,
  '23514', 'product_without_ncm', 'an invoicing org cannot store a product without NCM');
SELECT lives_ok($$ INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, gtin14, fiscal, created_at, updated_at)
  VALUES ('org-g', 'unit-g', 'i1', 'product', 'X', 100, 'visible', false, false, NULL, NULL, NULL, now(), now()) $$,
  'an inactive product without NCM is stored, out of sale');
SELECT throws_ok($$ UPDATE public.catalog_items SET active = true WHERE id = 'i1' $$,
  '23514', 'product_without_ncm', 'activating it without NCM is refused');
SELECT lives_ok($$ UPDATE public.catalog_items SET ncm = '33051000', active = true WHERE id = 'i1' $$,
  'filling the NCM lets it be activated');
SELECT lives_ok($$ INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, gtin14, fiscal, created_at, updated_at)
  VALUES ('org-g', 'unit-g', 'n3', 'product', 'X', 100, 'visible', true, false, NULL, '07899000000048', NULL, now(), now()) $$,
  'the product base NCM of the barcode is enough');
SELECT lives_ok($$ INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, gtin14, fiscal, created_at, updated_at)
  VALUES ('org-g', 'unit-g', 'n4', 'product', 'X', 100, 'visible', true, false, '33051000', NULL, NULL, now(), now()) $$,
  'a product with NCM is stored');
SELECT throws_ok($$ UPDATE public.catalog_items SET ncm = NULL WHERE id = 'n4' $$,
  '23514', 'product_without_ncm', 'clearing the NCM is refused');

UPDATE public.unit_nfce_settings SET enabled = false WHERE unit_id = 'unit-g';
INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, created_at, updated_at)
  VALUES ('org-g', 'unit-g', 'old', 'product', 'Old', 100, 'visible', true, false, now(), now());
UPDATE public.unit_nfce_settings SET enabled = true WHERE unit_id = 'unit-g';
SELECT lives_ok($$ UPDATE public.catalog_items SET unit_stock = '{}'::jsonb WHERE id = 'old' $$,
  'stock moves on a legacy product without NCM still work');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-g');
SELECT throws_ok($$ INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, gtin14, fiscal, created_at, updated_at)
  VALUES ('org-g', 'unit-g', 'n5', 'product', 'X', 100, 'visible', true, false, NULL, NULL, NULL, now(), now()) $$,
  '23514', 'product_without_ncm', 'the Data API path is guarded too');

RESET ROLE;
INSERT INTO public.data_imports (org_id, id, source, entity, status, plan, summary, home_unit_id, created_by)
  VALUES ('org-g', 'imp-g', 'cashbarber', 'catalog', 'preview',
    '[{"entity":"product","externalId":"p1","name":"Sem NCM","categoryExternalId":null,"priceCents":100,"active":true,"publicVisible":false,"sku":null,"gtin14":null,"stockByBranch":{}},
      {"entity":"product","externalId":"p2","name":"Conhecido","categoryExternalId":null,"priceCents":100,"active":true,"publicVisible":false,"sku":null,"gtin14":"07899000000048","stockByBranch":{}}]',
    '{}', 'unit-g', 'owner-g');
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-g');
SELECT is(public.apply_catalog_import('org-g', 'imp-g', 'none',
    '[{"entity":"product","externalId":"p1","action":"create"},{"entity":"product","externalId":"p2","action":"create"}]') ->> 'pendingNcm',
  '1', 'an import lands products without NCM inactive, without breaking the batch');

SELECT * FROM finish();
ROLLBACK;
