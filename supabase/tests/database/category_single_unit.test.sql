-- Every category belongs to one unit (20270206100000_category_single_unit.sql):
-- the unit is of its org and never changes, items and plans only use
-- categories of their own unit, and the Free limit counts per unit.
BEGIN;
SELECT plan(14);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-cu', 'cu@t', 'Owner', true, true, now(), now()),
  ('owner-cx', 'cx@t', 'Other owner', true, true, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-cu', 'org-cu', 'Org', 'org-cu', 'barbershop', 'owner-cu', '{}', now(), now()),
  ('org-cx', 'org-cx', 'Other', 'org-cx', 'barbershop', 'owner-cx', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-cu', 'org-cu_owner-cu', 'owner-cu', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org-cx', 'org-cx_owner-cx', 'owner-cx', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-cu', 'u-1', 'Centro', 'cu-1', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now()),
  ('org-cu', 'u-2', 'Bairro', 'cu-2', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now()),
  ('org-cx', 'u-x', 'Outra', 'cx-1', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now());
INSERT INTO public.categories (org_id, id, name, active, unit_id, created_at, updated_at) VALUES
  ('org-cx', 'cat-x', 'Alheia', true, 'u-x', now(), now());
INSERT INTO public.subscription_plans (org_id, id, unit_id, name, price_cents, billing_cycle, active, usage_limit_kind,
  usage_limit, included_item_ids, included_category_ids, created_at, updated_at) VALUES
  ('org-cu', 'plan-1', 'u-1', 'Mensal', 9000, 'monthly', true, 'unlimited', '{}', '[]', '[]', now(), now());
DELETE FROM public.unit_billing WHERE org_id = 'org-cu';
UPDATE public.free_quotas SET max_count = 1 WHERE quota = 'categories';

CREATE FUNCTION pg_temp.category(p_id text, p_unit text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.categories (org_id, id, name, active, unit_id, created_at, updated_at)
  VALUES ('org-cu', p_id, p_id, true, p_unit, now(), now());
$$;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000',
  'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', 'owner-cu'))::text, true);
SET LOCAL ROLE authenticated;

SELECT lives_ok($$ SELECT pg_temp.category('cat-1', 'u-1') $$, 'a category is created in a unit');
SELECT throws_ok($$ SELECT pg_temp.category('cat-2', 'u-1') $$, '54000', NULL,
  'the Free limit counts in the unit');
SELECT lives_ok($$ SELECT pg_temp.category('cat-3', 'u-2') $$,
  'another unit has its own Free limit');
SELECT lives_ok($$ UPDATE public.categories SET name = 'renamed' WHERE id = 'cat-1' $$,
  'editing a counted category is not a new entry');
SELECT throws_ok($$ UPDATE public.categories SET unit_id = 'u-2' WHERE id = 'cat-1' $$, '22023', NULL,
  'a category never moves to another unit');
SELECT throws_ok($$ SELECT pg_temp.category('cat-4', NULL) $$, '23502', NULL,
  'a category belongs to a unit');
SELECT throws_ok($$ SELECT pg_temp.category('cat-5', 'u-x') $$, '23503', NULL,
  'a category belongs only to a unit of its org');
SELECT is_empty($$ SELECT id FROM public.categories WHERE org_id = 'org-cx' $$,
  'another org''s categories are not visible');

SELECT throws_ok($$ INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active,
  duration_minutes, unit_id, public_visible, category_id, created_at, updated_at)
  VALUES ('org-cu', 'svc-2', 'service', 'Corte', 100, 'visible', true, 30, 'u-2', true, 'cat-1', now(), now()) $$,
  '23503', NULL, 'an item uses only a category of its unit');
SELECT lives_ok($$ INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active,
  duration_minutes, unit_id, public_visible, category_id, created_at, updated_at)
  VALUES ('org-cu', 'svc-1', 'service', 'Corte', 100, 'visible', true, 30, 'u-1', true, 'cat-1', now(), now()) $$,
  'an item uses a category of its unit');
SELECT throws_ok($$ INSERT INTO public.plan_included_categories (org_id, plan_id, category_id)
  VALUES ('org-cu', 'plan-1', 'cat-3') $$, '23503', NULL, 'a plan covers only categories of its unit');
SELECT lives_ok($$ INSERT INTO public.plan_included_categories (org_id, plan_id, category_id)
  VALUES ('org-cu', 'plan-1', 'cat-1') $$, 'a plan covers a category of its unit');

RESET ROLE;
INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org-cu', 'u-2');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT pg_temp.category('cat-6', 'u-2') $$, 'a paid unit is not limited');

RESET ROLE;
SELECT is(private.category_quota_used('org-cu', 'u-1'), 1::bigint, 'a category counts only in its unit');

SELECT * FROM finish();
ROLLBACK;
