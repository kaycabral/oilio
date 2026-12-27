-- Categories per unit (20270204100000_categories_per_unit.sql): a category
-- lists the units of its org it is offered in, and the Free limit on
-- categories counts in each unit, not in the whole org.
BEGIN;
SELECT plan(11);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-cu', 'cu@t', 'Owner', true, true, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-cu', 'org-cu', 'Org', 'org-cu', 'barbershop', 'owner-cu', '{}', now(), now()),
  ('org-cx', 'org-cx', 'Other', 'org-cx', 'barbershop', 'owner-cu', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-cu', 'org-cu_owner-cu', 'owner-cu', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-cu', 'u-1', 'Centro', 'cu-1', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now()),
  ('org-cu', 'u-2', 'Bairro', 'cu-2', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now()),
  ('org-cx', 'u-x', 'Outra', 'cx-1', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now());
DELETE FROM public.unit_billing WHERE org_id = 'org-cu';
UPDATE public.free_quotas SET max_count = 1 WHERE quota = 'categories';

CREATE FUNCTION pg_temp.category(p_id text, p_units jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.categories (org_id, id, name, active, unit_ids, created_at, updated_at)
  VALUES ('org-cu', p_id, p_id, true, p_units, now(), now());
$$;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000',
  'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', 'owner-cu'))::text, true);
SET LOCAL ROLE authenticated;

SELECT lives_ok($$ SELECT pg_temp.category('cat-1', '["u-1"]') $$, 'a category is created in a unit');
SELECT throws_ok($$ SELECT pg_temp.category('cat-2', '["u-1"]') $$, '54000', NULL,
  'the Free limit counts in the unit');
SELECT lives_ok($$ SELECT pg_temp.category('cat-3', '["u-2"]') $$,
  'another unit has its own Free limit');
SELECT throws_ok($$ UPDATE public.categories SET unit_ids = '["u-1", "u-2"]' WHERE id = 'cat-3' $$, '54000', NULL,
  'offering a category in a unit at the limit is refused');
SELECT lives_ok($$ UPDATE public.categories SET name = 'renamed' WHERE id = 'cat-1' $$,
  'editing a counted category is not a new entry');
SELECT throws_ok($$ SELECT pg_temp.category('cat-4', '[]') $$, '23514', NULL,
  'a category is offered in at least one unit');

RESET ROLE;
UPDATE public.free_quotas SET max_count = 5 WHERE quota = 'categories';
SET LOCAL ROLE authenticated;

SELECT throws_ok($$ SELECT pg_temp.category('cat-5', '["u-x"]') $$, '23503', NULL,
  'a category is offered only in units of its org');
SELECT lives_ok($$ UPDATE public.categories SET unit_ids = '["u-1", "u-2"]' WHERE id = 'cat-3' $$,
  'a category is offered in several units');

RESET ROLE;
INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org-cu', 'u-2');
UPDATE public.free_quotas SET max_count = 1 WHERE quota = 'categories';
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT pg_temp.category('cat-6', '["u-2"]') $$, 'a paid unit is not limited');

RESET ROLE;
SELECT is(private.category_quota_used('org-cu', 'u-1'), 2::bigint, 'a category in two units counts in each');
SELECT is(private.free_quota_used('org-cu', 'categories'), 2::bigint,
  'the org-wide figure is the fullest unit');

SELECT * FROM finish();
ROLLBACK;
