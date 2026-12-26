-- Schema hygiene and role-free authorization (20261209100000_schema_hygiene.sql,
-- 20261209110000_authz_without_role.sql).
BEGIN;
SELECT plan(16);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SELECT col_type_is('public', 'appointments', 'created_at', 'timestamp with time zone', 'appointments.created_at is timestamptz');
SELECT col_type_is('public', 'appointments', 'updated_at', 'timestamp with time zone', 'appointments.updated_at is timestamptz');
SELECT col_type_is('public', 'users', 'birth_date', 'date', 'users.birth_date is a date');
SELECT has_table('public', 'products', 'the product base is plural');
SELECT hasnt_table('public', 'product', 'the singular table is gone');
SELECT hasnt_function('private', 'is_manager', ARRAY['text'], 'the role-based manager check is gone');

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-h', 'o@t', 'Owner', true, false, now(), now()),
  ('mgr-h', 'm@t', 'Manager', true, false, now(), now()),
  ('pro-h', 'p@t', 'Pro', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-h', 'org-h', 'Org H', 'org-h', 'barbershop', 'owner-h', '{}', now(), now());

SELECT throws_ok($$ INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at)
  VALUES ('org-x', 'org-x', 'X', 'org-x', 'barbershop', 'ghost', '{}', now(), now()) $$,
  '23503', NULL, 'an org owner must be a real user');
SELECT throws_ok($$ INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at)
  VALUES ('org-h', 'org-h_ghost', 'ghost', 'manager', 'active', now(), '{}', now()) $$,
  '23503', NULL, 'a membership must point to a real user');

INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-h', 'org-h_owner-h', 'owner-h', 'manager', 'active', now(), private.default_permissions('owner'), now()),
  ('org-h', 'org-h_mgr-h', 'mgr-h', 'manager', 'active', now(), private.default_permissions('manager'), now());

SELECT is((SELECT access_kind FROM public.memberships WHERE id = 'org-h_owner-h'), 'owner',
  'the org owner''s membership is always labelled owner');
SELECT throws_ok($$ INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at)
  VALUES ('org-h', 'org-h_pro-h', 'pro-h', 'owner', 'active', now(), '{}', now()) $$,
  '42501', 'owner_role_reserved', 'nobody else can be labelled owner');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-h');
SELECT ok(private.is_owner('org-h'), 'ownership comes from orgs.owner_user_id');
SELECT ok(private.can('org-h', 'canManageBilling'), 'the owner holds every permission');

SELECT pg_temp.as_user('mgr-h');
SELECT ok(NOT private.is_owner('org-h'), 'a manager is not the owner');
SELECT throws_ok($$ INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at)
  VALUES ('org-h', 'org-h_pro-h', 'pro-h', 'owner', 'active', now(), '{}', now()) $$,
  '42501', NULL, 'a manager cannot mint another owner');
UPDATE public.memberships SET status = 'suspended' WHERE id = 'org-h_owner-h';
SELECT is((SELECT status FROM public.memberships WHERE id = 'org-h_owner-h'), 'active',
  'a manager cannot touch the owner''s membership');

SELECT is((SELECT count(*)::int FROM public.search_products('leite', 5)), 0, 'search_products reads the plural table');

SELECT * FROM finish();
ROLLBACK;
