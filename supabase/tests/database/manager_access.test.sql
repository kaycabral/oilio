-- Manager = owner except deleting the account or the company
-- (20261205100000_manager_full_access.sql).
BEGIN;
SELECT plan(9);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SELECT is(private.default_permissions('manager') - 'canHaveAgenda' - 'canManageOwnAgenda' - 'canBeBooked' - 'canEarnCommission',
          private.default_permissions('owner') - 'canHaveAgenda' - 'canManageOwnAgenda' - 'canBeBooked' - 'canEarnCommission',
          'manager defaults match the owner''s management flags');
SELECT is((private.default_permissions('manager') ->> 'canManageBilling')::boolean, true, 'manager manages billing');

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-m', 'o@t', 'Owner', true, false, now(), now()),
  ('mgr-m', 'm@t', 'Manager', true, false, now(), now()),
  ('recep-m', 'r@t', 'Recep', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-m', 'org-m', 'Org M', 'org-m', 'barbershop', 'owner-m', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-m', 'org-m_owner-m', 'owner-m', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org-m', 'org-m_mgr-m', 'mgr-m', 'manager', 'active', now(), private.default_permissions('manager'), now()),
  ('org-m', 'org-m_recep-m', 'recep-m', 'receptionist', 'active', now(), private.default_permissions('receptionist'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-m', 'unit-m', 'Unit M', 'unit-m', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_id, public_visible, duration_minutes, required_resources, created_at, updated_at) VALUES
  ('org-m', 'svc-m', 'service', 'Corte', 5000, 'visible', true, 'unit-m', false, 30, '[]', now(), now());

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('mgr-m');

SELECT lives_ok($$ DELETE FROM public.catalog_items WHERE id = 'svc-m' $$, 'manager deletes a catalog item');
SELECT is((SELECT count(*)::int FROM public.catalog_items WHERE id = 'svc-m'), 0, 'the catalog item is gone');

UPDATE public.memberships SET access_kind = 'manager' WHERE id = 'org-m_owner-m';
UPDATE public.memberships SET status = 'suspended' WHERE id = 'org-m_owner-m';
DELETE FROM public.memberships WHERE id = 'org-m_owner-m';
SELECT results_eq($$ SELECT access_kind, status FROM public.memberships WHERE id = 'org-m_owner-m' $$,
  $$ VALUES ('owner'::text, 'active'::text) $$, 'manager cannot demote, suspend or remove the owner');

SELECT throws_ok($$ UPDATE public.memberships SET access_kind = 'owner' WHERE id = 'org-m_recep-m' $$,
  '42501', NULL, 'manager cannot grant the owner role');
SELECT lives_ok($$ UPDATE public.memberships SET access_kind = 'member_operator' WHERE id = 'org-m_recep-m' $$,
  'manager changes another member''s role');

SELECT pg_temp.as_user('owner-m');
SELECT lives_ok($$ UPDATE public.memberships SET status = 'suspended' WHERE id = 'org-m_mgr-m' $$,
  'owner still manages the manager');
SELECT is((SELECT status FROM public.memberships WHERE id = 'org-m_mgr-m'), 'suspended', 'the manager is suspended');

SELECT * FROM finish();
ROLLBACK;
