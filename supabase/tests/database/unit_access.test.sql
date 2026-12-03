-- Unit access (20261204100000_member_unit_access.sql): memberships.access_unit_ids
-- limits the unit tables in RLS, and set_member_units widens or narrows it.
BEGIN;
SELECT plan(16);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now()),
  ('boss', 'b@t', 'Boss', true, true, now(), now()),
  ('lead', 'l@t', 'Lead', true, true, now(), now()),
  ('desk', 'd@t', 'Desk', true, true, now(), now()),
  ('pro', 'p@t', 'Pro', true, true, now(), now()),
  ('client', 'c@t', 'Client', true, true, now(), now());

INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());

INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at)
SELECT 'org', v.id, v.id, v.id, 'America/Sao_Paulo', 'fixed', 'informal',
       '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', now(), now()
FROM (VALUES ('u1'), ('u2')) AS v(id);

INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, access_unit_ids, updated_at)
SELECT 'org', 'org_' || v.uid, v.uid, v.role, 'active', now(), private.default_permissions(v.role), v.access, now()
FROM (VALUES ('owner', 'owner', NULL::jsonb),
             ('boss', 'manager', NULL),
             ('lead', 'manager', '["u1"]'),
             ('desk', 'receptionist', '["u1"]'),
             ('pro', 'member_operator', '["u1"]')) AS v(uid, role, access);

INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at)
VALUES ('org', 'op-pro', 'pro', 'org_pro', '["u1"]', '["svc-1","svc-2"]', now(), now());

INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, unit_ids, public_visible, created_at, updated_at) VALUES
  ('org', 'svc-1', 'service', 'Corte', 3000, 'visible', true, 30, '["u1"]', true, now(), now()),
  ('org', 'svc-2', 'service', 'Barba', 3000, 'visible', true, 30, '["u2"]', true, now(), now());

INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org', 'cust', 'client', now(), now());

INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org', 'ord-1', 'u1', 'cust', 'open', 0, 0, 0, '[]', now(), now()),
  ('org', 'ord-2', 'u2', 'cust', 'open', 0, 0, 0, '[]', now(), now());

SELECT throws_ok($$ UPDATE public.memberships SET access_unit_ids = '["u1"]' WHERE id = 'org_owner' $$,
  '23514', NULL, 'an owner always has every unit');
SELECT throws_ok($$ UPDATE public.memberships SET access_unit_ids = '[]' WHERE id = 'org_desk' $$,
  '23514', NULL, 'access is NULL (every unit) or a non-empty list');

SET LOCAL ROLE authenticated;

SELECT pg_temp.as_user('desk');
SELECT results_eq($$ SELECT id FROM public.orders ORDER BY id $$, $$ VALUES ('ord-1') $$,
  'a member reads only the units they can access');
SELECT throws_ok($$ INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at)
  VALUES ('org', 'ord-3', 'u2', 'cust', 'open', 0, 0, 0, '[]', now(), now()) $$,
  '42501', NULL, 'nor writes into another unit');
SELECT is_empty($$ UPDATE public.orders SET discount_cents = 1 WHERE id = 'ord-2' RETURNING id $$,
  'nor updates another unit');

SELECT pg_temp.as_user('owner');
SELECT results_eq($$ SELECT count(*)::int FROM public.orders $$, $$ VALUES (2) $$, 'the owner reads every unit');
SELECT pg_temp.as_user('boss');
SELECT results_eq($$ SELECT count(*)::int FROM public.orders $$, $$ VALUES (2) $$,
  'a manager with every unit reads every unit');

SELECT pg_temp.as_user('lead');
SELECT throws_ok($$ SELECT public.set_member_units('org', 'org_desk', '["u1","u2"]') $$, '42501', NULL,
  'a member cannot grant a unit they lack');
SELECT throws_ok($$ SELECT public.set_member_units('org', 'org_desk', NULL) $$, '42501', NULL,
  'nor every unit');

SELECT pg_temp.as_user('desk');
SELECT throws_ok($$ SELECT public.set_member_units('org', 'org_pro', '["u1"]') $$, '42501', NULL,
  'a receptionist cannot change access');

SELECT pg_temp.as_user('owner');
SELECT throws_ok($$ SELECT public.set_member_units('org', 'org_owner', '["u1"]') $$, 'P0001', NULL,
  'the owner keeps every unit');
SELECT throws_ok($$ SELECT public.set_member_units('org', 'org_desk', '["nope"]') $$, '22023', NULL,
  'unknown units are refused');
SELECT lives_ok($$ SELECT public.set_member_units('org', 'org_pro', '["u2"]') $$, 'the owner moves a professional');
RESET ROLE;
SELECT results_eq($$ SELECT m.access_unit_ids, mo.unit_ids, mo.catalog_service_ids
  FROM public.memberships m JOIN public.member_operations mo ON mo.member_id = m.id WHERE m.id = 'org_pro' $$,
  $$ VALUES ('["u2"]'::jsonb, '["u2"]'::jsonb, '["svc-2"]'::jsonb) $$,
  'a professional acts where they have access and drops services of other units');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner');
SELECT lives_ok($$ SELECT public.set_member_units('org', 'org_desk', NULL) $$, 'the owner grants every unit');
SELECT pg_temp.as_user('desk');
SELECT results_eq($$ SELECT count(*)::int FROM public.orders $$, $$ VALUES (2) $$,
  'with every unit the member reads them all');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
