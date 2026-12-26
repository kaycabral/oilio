-- Business settings follow canManageOperators and undoing a sale follows
-- canViewFinancials, not the coarse role (20261206100000_capability_gates.sql).
BEGIN;
SELECT plan(8);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-g', 'o@t', 'Owner', true, false, now(), now()),
  ('fin-g', 'f@t', 'Fin', true, false, now(), now()),
  ('team-g', 't@t', 'Team', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-g', 'org-g', 'Org G', 'org-g', 'barbershop', 'owner-g', '{}', now(), now());
INSERT INTO public.org_roles (org_id, id, name, permissions) VALUES
  ('org-g', 'only-fin', 'Só financeiro', '{"canViewFinancials": true}'),
  ('org-g', 'only-team', 'Só equipe', '{"canHaveAgenda": true, "canManageOperators": true}');
INSERT INTO public.memberships (org_id, id, user_id, access_kind, role_id, status, joined_at, permissions, updated_at) VALUES
  ('org-g', 'org-g_owner-g', 'owner-g', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now()),
  ('org-g', 'org-g_fin-g', 'fin-g', 'receptionist', 'only-fin', 'active', now(), '{}', now()),
  ('org-g', 'org-g_team-g', 'team-g', 'receptionist', 'only-team', 'active', now(), '{}', now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-g', 'unit-g', 'Unit G', 'unit-g', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());

SELECT is((SELECT access_kind FROM public.memberships WHERE id = 'org-g_team-g'), 'manager',
  'a custom role with team management is a manager kind, even with an agenda');

SET LOCAL ROLE authenticated;

SELECT pg_temp.as_user('fin-g');
UPDATE public.orgs SET name = 'Hacked' WHERE org_id = 'org-g';
UPDATE public.units SET name = 'Hacked' WHERE id = 'unit-g';
SELECT pg_temp.as_user('team-g');
SELECT is((SELECT name FROM public.orgs WHERE org_id = 'org-g'), 'Org G', 'finance alone cannot edit the business');
SELECT is((SELECT name FROM public.units WHERE id = 'unit-g'), 'Unit G', 'finance alone cannot edit units');

SELECT lives_ok($$ UPDATE public.orgs SET name = 'Org G2' WHERE org_id = 'org-g' $$, 'team management edits the business');
SELECT is((SELECT name FROM public.orgs WHERE org_id = 'org-g'), 'Org G2', 'the business name changed');
SELECT lives_ok($$ UPDATE public.units SET name = 'Unit G2' WHERE id = 'unit-g' $$, 'team management edits units');
SELECT is((SELECT name FROM public.units WHERE id = 'unit-g'), 'Unit G2', 'the unit name changed');

SELECT throws_ok($$ SELECT public.undo_close_order('org-g', 'none') $$, '42501', 'not_a_manager',
  'undoing a sale needs finance, not team management');

SELECT * FROM finish();
ROLLBACK;
