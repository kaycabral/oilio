-- Single-unit catalog (20261222130000_single_unit_catalog.sql): every catalog
-- item and every plan belongs to exactly one unit of its org, that unit never
-- changes, a product counts stock only in its own unit, the public catalog of
-- a unit lists only that unit's services, and a catalog import links only to
-- items of the import's unit.
BEGIN;
SELECT plan(12);

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now()),
  ('org-b', 'org-b', 'Org B', 'org-b', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, mobile, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Centro', 'centro', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', true, '5511987654321', now(), now()),
  ('org', 'unit-b', 'Sul', 'sul', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua B","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', true, '5511987654322', now(), now()),
  ('org-b', 'unit-other-org', 'Fora', 'fora', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua C","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', false, NULL, now(), now());

INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, unit_id, public_visible, created_at, updated_at) VALUES
  ('org', 'svc-a', 'service', 'Corte Centro', 5000, 'visible', true, 30, 'unit-a', true, now(), now()),
  ('org', 'svc-b', 'service', 'Corte Sul', 6000, 'visible', true, 45, 'unit-b', true, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_stock, unit_id, public_visible, created_at, updated_at) VALUES
  ('org', 'prod-a', 'product', 'Pomada', 3000, 'visible', true, '{"unit-a":4}', 'unit-a', false, now(), now());

SELECT col_not_null('public', 'catalog_items', 'unit_id', 'a catalog item always has its unit');
SELECT col_not_null('public', 'subscription_plans', 'unit_id', 'a plan always has its unit');

SELECT throws_ok($$INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, unit_id, public_visible, created_at, updated_at)
  VALUES ('org', 'svc-x', 'service', 'X', 100, 'visible', true, 30, 'unit-other-org', false, now(), now())$$,
  '23503', NULL, 'an item cannot belong to a unit of another org');
SELECT throws_ok($$INSERT INTO public.subscription_plans (org_id, id, unit_id, name, price_cents, billing_cycle, active, usage_limit_kind, usage_limit, included_item_ids, included_category_ids, created_at, updated_at)
  VALUES ('org', 'plan-x', 'unit-other-org', 'X', 100, 'monthly', true, 'unlimited', '{}', '[]', '[]', now(), now())$$,
  '23503', NULL, 'a plan cannot belong to a unit of another org');

INSERT INTO public.subscription_plans (org_id, id, unit_id, name, price_cents, billing_cycle, active, usage_limit_kind, usage_limit, included_item_ids, included_category_ids, created_at, updated_at)
  VALUES ('org', 'plan-a', 'unit-a', 'Mensal', 9000, 'monthly', true, 'unlimited', '{}', '[]', '[]', now(), now());

SELECT throws_ok($$UPDATE public.catalog_items SET unit_id = 'unit-b' WHERE id = 'svc-a'$$,
  '22023', NULL, 'an item never moves to another unit');
SELECT throws_ok($$UPDATE public.subscription_plans SET unit_id = 'unit-b' WHERE id = 'plan-a'$$,
  '22023', NULL, 'a plan never moves to another unit');
SELECT lives_ok($$UPDATE public.catalog_items SET name = 'Corte Centro', unit_id = 'unit-a' WHERE id = 'svc-a'$$,
  'rewriting the same unit is not a move');

SELECT throws_ok($$UPDATE public.catalog_items SET unit_stock = '{"unit-a":4,"unit-b":1}' WHERE id = 'prod-a'$$,
  '23514', NULL, 'a product cannot count stock in another unit');
SELECT throws_ok($$UPDATE public.catalog_items SET unit_stock = '{"unit-b":1}' WHERE id = 'prod-a'$$,
  '23514', NULL, 'a product counts stock only under its own unit');

SELECT results_eq($$SELECT id, price_cents, duration_minutes FROM public.public_unit_services('org', 'unit-a')$$,
  $$VALUES ('svc-a'::text, 5000::bigint, 30::bigint)$$, 'the public catalog of a unit lists only its services');
SELECT results_eq($$SELECT id, price_cents, duration_minutes FROM public.public_unit_services('org', 'unit-b')$$,
  $$VALUES ('svc-b'::text, 6000::bigint, 45::bigint)$$, 'each unit shows its own price and duration');

INSERT INTO public.data_imports (org_id, id, source, entity, status, plan, summary, home_unit_id, created_by)
  VALUES ('org', 'imp1', 'cashbarber', 'catalog', 'preview', '[
    {"entity":"service","externalId":"21","name":"Corte","categoryExternalId":null,"priceCents":3500,"active":true,"publicVisible":true,"durationMinutes":30}
  ]', '{}', 'unit-a', 'owner');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.apply_catalog_import('org', 'imp1', 'b1',
  '[{"entity":"service","externalId":"21","action":"link","localId":"svc-b"}]')$$,
  '22023', NULL, 'an import cannot link to an item of another unit');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
