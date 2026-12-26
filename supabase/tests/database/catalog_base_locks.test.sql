-- Base locks (20270122100000_catalog_base_locks.sql): an item whose barcode is
-- in the product base keeps its gtin14 and measure_unit against the store;
-- service_role still writes them, and an insert takes the base unit.
BEGIN;
SELECT plan(9);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-l', 'o@l', 'Owner', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-l', 'org-l', 'Org L', 'org-l', 'barbershop', 'owner-l', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, role_id, status, joined_at, permissions, updated_at) VALUES
  ('org-l', 'org-l_owner-l', 'owner-l', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, mobile, created_at, updated_at) VALUES
  ('org-l', 'unit-l', 'L', 'l', 'America/Manaus', 'appointment', 'informal', '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', true, '5592987654321', now(), now());
UPDATE public.users SET current_org_id = 'org-l' WHERE uid = 'owner-l';

INSERT INTO public.products (gtin14, name, source, name_score, ncm, utrib) VALUES
  ('07899000000048', 'Known', 'external', 90, '33051000', 'KG'),
  ('07899000000055', 'No unit', 'external', 90, '33051000', NULL);
INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, gtin14, measure_unit, created_at, updated_at) VALUES
  ('org-l', 'unit-l', 'known', 'product', 'Known', 100, 'visible', true, false, '33051000', '07899000000048', 'un', now(), now()),
  ('org-l', 'unit-l', 'nounit', 'product', 'No unit', 100, 'visible', true, false, '33051000', '07899000000055', 'cx', now(), now()),
  ('org-l', 'unit-l', 'free', 'product', 'Free', 100, 'visible', true, false, '33051000', NULL, 'un', now(), now()),
  ('org-l', 'unit-l', 'outside', 'product', 'Outside', 100, 'visible', true, false, '33051000', '07899000000062', 'un', now(), now());

SELECT is((SELECT measure_unit FROM public.catalog_items WHERE id = 'known'), 'kg',
  'an insert takes the base unit when the base has one');
SELECT is((SELECT measure_unit FROM public.catalog_items WHERE id = 'nounit'), 'cx',
  'an insert keeps the sent unit when the base has none');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-l');
SELECT throws_ok($$ UPDATE public.catalog_items SET measure_unit = 'un' WHERE id = 'nounit' $$,
  '42501', 'catalog_item_base_locked', 'the store cannot change the unit of a base item');
SELECT throws_ok($$ UPDATE public.catalog_items SET gtin14 = '07899000000062' WHERE id = 'known' $$,
  '42501', 'catalog_item_base_locked', 'the store cannot change the barcode of a base item');
SELECT throws_ok($$ UPDATE public.catalog_items SET gtin14 = '07899000000048' WHERE id = 'free' $$,
  '42501', 'catalog_item_base_locked', 'the store cannot point an item at a base barcode');
SELECT lives_ok($$ UPDATE public.catalog_items SET name = 'Renamed', price_cents = 200, active = false WHERE id = 'known' $$,
  'the store still edits name, price and active of a base item');
SELECT lives_ok($$ UPDATE public.catalog_items SET measure_unit = 'kg' WHERE id = 'free' $$,
  'an item without barcode keeps an editable unit');
SELECT lives_ok($$ UPDATE public.catalog_items SET measure_unit = 'kg' WHERE id = 'outside' $$,
  'an item with a barcode outside the base keeps an editable unit');

RESET ROLE;
SET LOCAL ROLE service_role;
SELECT lives_ok($$ UPDATE public.catalog_items SET measure_unit = 'un' WHERE id = 'nounit' $$,
  'service_role still sets the unit of a base item');

SELECT * FROM finish();
ROLLBACK;
