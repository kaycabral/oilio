-- Catalog import (20261216110000_catalog_import.sql): only the owner starts and
-- applies; each item follows the owner's choice (create, link or leave out),
-- created items land in the import's unit with the chosen branch's stock,
-- linking never changes the org's item, and the Free limit leaves the rest out.
BEGIN;
SELECT plan(19);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('manager', 'm@t', 'Manager', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org', 'org_manager', 'manager', 'manager', 'active', now(), private.default_permissions('manager'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Centro', 'centro', 'America/Sao_Paulo', 'fixed', 'informal',
   '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', now(), now());
INSERT INTO public.categories (org_id, id, name, active, created_at, updated_at) VALUES
  ('org', 'cat-own', 'Barba', true, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, unit_ids, public_visible, created_at, updated_at) VALUES
  ('org', 'svc-own', 'service', 'Barba completa', 4000, 'visible', true, 30, '["unit-a"]', true, now(), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('manager');
SELECT throws_ok($$SELECT public.start_catalog_import('org', 'session', 'unit-a')$$,
  '42501', NULL, 'a manager cannot start a catalog import');
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.start_catalog_import('org', 'session', 'unit-x')$$,
  '22023', NULL, 'the catalog lands in a unit of the org');
RESET ROLE;

SELECT throws_ok($$INSERT INTO public.data_imports (org_id, id, source, entity, status, plan, summary, created_by)
  VALUES ('org', 'imp-nounit', 'cashbarber', 'catalog', 'preview', '[]', '{}', 'owner')$$,
  '23514', NULL, 'a catalog import always has its unit');

INSERT INTO public.data_imports (org_id, id, source, entity, status, plan, summary, home_unit_id, created_by)
  VALUES ('org', 'imp1', 'cashbarber', 'catalog', 'preview', '[
    {"entity":"category","externalId":"10","name":"Cabelo"},
    {"entity":"category","externalId":"11","name":"Barba"},
    {"entity":"service","externalId":"20","name":"Corte","categoryExternalId":"10","priceCents":4500,"active":true,"publicVisible":true,"durationMinutes":40},
    {"entity":"service","externalId":"21","name":"Barba","categoryExternalId":"11","priceCents":3500,"active":true,"publicVisible":true,"durationMinutes":30},
    {"entity":"service","externalId":"22","name":"Pezinho","categoryExternalId":null,"priceCents":1500,"active":true,"publicVisible":false,"durationMinutes":30},
    {"entity":"product","externalId":"30","name":"Pomada","categoryExternalId":"10","priceCents":3000,"active":true,"publicVisible":false,"sku":"POM-1","gtin14":"07891234567895","stockByBranch":{"b1":-2,"b2":9}}
  ]', '{}', 'unit-a', 'owner');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('manager');
SELECT throws_ok($$SELECT public.apply_catalog_import('org', 'imp1', 'b1', '[]')$$,
  '42501', NULL, 'a manager cannot apply a catalog import');

SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.apply_catalog_import('org', 'imp1', 'b1',
  '[{"entity":"service","externalId":"21","action":"link","localId":"nope"}]')$$,
  '22023', NULL, 'linking to an item the org does not have is refused');
SELECT is(public.apply_catalog_import('org', 'imp1', 'b1', '[
    {"entity":"category","externalId":"10","action":"create"},
    {"entity":"category","externalId":"11","action":"link","localId":"cat-own"},
    {"entity":"service","externalId":"20","action":"create"},
    {"entity":"service","externalId":"21","action":"link","localId":"svc-own"},
    {"entity":"service","externalId":"22","action":"skip"},
    {"entity":"product","externalId":"30","action":"create"}
  ]'),
  '{"created":3,"linked":2,"skipped":1,"overQuota":0}'::jsonb, 'applying reports what was done');
RESET ROLE;

SELECT is((SELECT count(*)::int FROM public.categories WHERE org_id = 'org'), 2,
  'only the category chosen to be created is created');
SELECT is((SELECT c.name FROM public.catalog_items i JOIN public.categories c ON c.id = i.category_id
  WHERE i.org_id = 'org' AND i.name = 'Corte'), 'Cabelo', 'a created service goes into its created category');
SELECT results_eq($$SELECT duration_minutes, price_cents, unit_ids FROM public.catalog_items WHERE name = 'Corte'$$,
  $$VALUES (40::bigint, 4500::bigint, '["unit-a"]'::jsonb)$$, 'a created service keeps duration and price, in the import unit');
SELECT is((SELECT required_resources FROM public.catalog_items WHERE name = 'Corte'), '[]'::jsonb,
  'a created service has the shape the app reads');
SELECT is((SELECT count(*)::int FROM public.catalog_item_units u JOIN public.catalog_items i ON i.id = u.catalog_item_id
  WHERE i.name = 'Corte' AND u.unit_id = 'unit-a'), 1, 'the created item is offered in the unit');
SELECT results_eq($$SELECT name, price_cents FROM public.catalog_items WHERE id = 'svc-own'$$,
  $$VALUES ('Barba completa'::text, 4000::bigint)$$, 'linking never changes the org item');
SELECT is((SELECT count(*)::int FROM public.catalog_items WHERE name = 'Pezinho'), 0, 'a left-out item is not created');
SELECT results_eq($$SELECT sku, gtin14, unit_stock FROM public.catalog_items WHERE name = 'Pomada'$$,
  $$VALUES ('POM-1'::text, '07891234567895'::text, '{"unit-a":-2}'::jsonb)$$,
  'a created product brings code, barcode and the chosen branch stock, negative included');
SELECT is((SELECT local_id FROM public.import_links WHERE entity = 'service' AND external_id = '21'), 'svc-own',
  'the link is remembered for the next import');
SELECT is((SELECT status FROM public.data_imports WHERE id = 'imp1'), 'applied', 'the import is applied');

UPDATE public.free_quotas SET max_count = 2 WHERE quota = 'catalogItems';
INSERT INTO public.data_imports (org_id, id, source, entity, status, plan, summary, home_unit_id, created_by)
  VALUES ('org', 'imp2', 'cashbarber', 'catalog', 'preview', '[
    {"entity":"service","externalId":"40","name":"Hidratação","categoryExternalId":null,"priceCents":5000,"active":true,"publicVisible":true,"durationMinutes":30}
  ]', '{}', 'unit-a', 'owner');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is(public.apply_catalog_import('org', 'imp2', 'b1',
  '[{"entity":"service","externalId":"40","action":"create"}]'),
  '{"created":0,"linked":0,"skipped":0,"overQuota":1}'::jsonb, 'past the Free limit the item is left out');
SELECT throws_ok($$SELECT public.apply_catalog_import('org', 'imp2', 'b1', '[]')$$,
  '55000', NULL, 'an applied import cannot be applied again');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.catalog_items WHERE name = 'Hidratação'), 0, 'nothing past the limit is created');

SELECT * FROM finish();
ROLLBACK;
