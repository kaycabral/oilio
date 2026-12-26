-- Roles per org (20261205110000_org_roles.sql): defaults seeded, custom roles
-- created/edited/duplicated/deleted through the functions, the membership
-- cache synced from the role.
BEGIN;
SELECT plan(30);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-r', 'o@t', 'Owner', true, false, now(), now()),
  ('mgr-r', 'm@t', 'Manager', true, false, now(), now()),
  ('recep-r', 'r@t', 'Recep', true, false, now(), now()),
  ('owner-x', 'x@t', 'Other', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-r', 'org-r', 'Org R', 'org-r', 'barbershop', 'owner-r', '{}', now(), now()),
  ('org-x', 'org-x', 'Org X', 'org-x', 'barbershop', 'owner-x', '{}', now(), now());

SELECT results_eq($$ SELECT id, name, base_key FROM public.org_roles WHERE org_id = 'org-r' ORDER BY id $$,
  $$ VALUES ('manager'::text, 'Gerente'::text, 'manager'::text),
            ('member_operator', 'Profissional', 'member_operator'),
            ('receptionist', 'Recepção', 'receptionist') $$,
  'a new org gets the three default roles');

INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-r', 'org-r_owner-r', 'owner-r', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org-r', 'org-r_mgr-r', 'mgr-r', 'manager', 'active', now(), '{}', now()),
  ('org-r', 'org-r_recep-r', 'recep-r', 'receptionist', 'active', now(), '{}', now()),
  ('org-x', 'org-x_owner-x', 'owner-x', 'owner', 'active', now(), private.default_permissions('owner'), now());

SELECT is((SELECT role_id FROM public.memberships WHERE id = 'org-r_mgr-r'), 'manager', 'a legacy insert lands on the kind''s default role');
SELECT is((SELECT permissions FROM public.memberships WHERE id = 'org-r_mgr-r'), private.default_permissions('manager'),
  'the membership caches the role''s flags');
SELECT is((SELECT role_id FROM public.memberships WHERE id = 'org-r_owner-r'), NULL, 'the owner has no role');

SET LOCAL ROLE authenticated;

SELECT pg_temp.as_user('recep-r');
SELECT is((SELECT count(*)::int FROM public.org_roles), 3, 'members read their org''s roles');
SELECT throws_ok($$ SELECT public.create_org_role('org-r', 'Caixa', NULL, '{}') $$, '42501', NULL,
  'a member without team management cannot create roles');
SELECT throws_ok($$ INSERT INTO public.org_roles (org_id, id, name, permissions) VALUES ('org-r', 'z', 'Z', '{}') $$,
  '42501', NULL, 'roles are not written directly');

SELECT pg_temp.as_user('owner-x');
SELECT is((SELECT count(*)::int FROM public.org_roles WHERE org_id = 'org-r'), 0, 'another org''s roles are invisible');
SELECT throws_ok($$ SELECT public.create_org_role('org-r', 'Caixa', NULL, '{}') $$, '42501', NULL,
  'another org cannot create roles here');

SELECT pg_temp.as_user('mgr-r');
SELECT lives_ok($$ SELECT set_config('test.caixa', public.create_org_role('org-r', '  Caixa ', 'Fecha comandas',
  '{"canViewFinancials": true, "canCreateAppointment": true, "bogus": true, "canManageCatalog": "yes"}'), true) $$,
  'a manager creates a custom role');
SELECT results_eq($$ SELECT name, description, base_key FROM public.org_roles WHERE id = current_setting('test.caixa') $$,
  $$ VALUES ('Caixa'::text, 'Fecha comandas'::text, NULL::text) $$, 'the name is trimmed');
SELECT is((SELECT permissions FROM public.org_roles WHERE id = current_setting('test.caixa')),
  private.normalize_permissions('{"canViewFinancials": true, "canCreateAppointment": true}'),
  'flags are normalized to the 13 known booleans');
SELECT throws_ok($$ SELECT public.create_org_role('org-r', 'caixa', NULL, '{}') $$, '23505', NULL,
  'role names are unique per org, case-insensitive');

SELECT lives_ok($$ SELECT public.assign_member_role('org-r', 'org-r_recep-r', current_setting('test.caixa')) $$,
  'a manager assigns the custom role');
SELECT results_eq($$ SELECT access_kind, (permissions ->> 'canViewFinancials')::boolean FROM public.memberships WHERE id = 'org-r_recep-r' $$,
  $$ VALUES ('receptionist'::text, true) $$, 'the member gets the role''s flags and kind');

SELECT lives_ok($$ SELECT public.update_org_role('org-r', current_setting('test.caixa'), 'Caixa', NULL,
  '{"canHaveAgenda": true, "canViewFinancials": true}') $$, 'a manager edits the role');
SELECT results_eq($$ SELECT access_kind, (permissions ->> 'canHaveAgenda')::boolean FROM public.memberships WHERE id = 'org-r_recep-r' $$,
  $$ VALUES ('member_operator'::text, true) $$, 'editing the role updates its members');
SELECT is((SELECT count(*)::int FROM public.member_operations WHERE org_id = 'org-r' AND user_id = 'recep-r'), 1,
  'gaining an agenda opens the member''s agenda');

SELECT throws_ok($$ SELECT public.delete_org_role('org-r', current_setting('test.caixa')) $$, 'P0001', 'role_in_use',
  'a role with members cannot be deleted');
SELECT throws_ok($$ SELECT public.delete_org_role('org-r', 'receptionist') $$, 'P0001', 'default_role_undeletable',
  'a default role cannot be deleted');

SELECT lives_ok($$ SELECT set_config('test.copy', public.duplicate_org_role('org-r', 'manager'), true) $$,
  'a manager duplicates a role');
SELECT results_eq($$ SELECT name, base_key, permissions FROM public.org_roles WHERE id = current_setting('test.copy') $$,
  $$ SELECT 'Gerente (cópia)'::text, NULL::text, private.default_permissions('manager') $$, 'the copy is a custom role');
SELECT lives_ok($$ SELECT public.delete_org_role('org-r', current_setting('test.copy')) $$, 'an unused custom role is deleted');

SELECT throws_ok($$ SELECT public.update_org_role('org-r', 'manager', 'Gerente', NULL, '{"canViewFinancials": true}') $$,
  'P0001', 'cannot_remove_own_team_access', 'a manager cannot take team management from their own role');
SELECT throws_ok($$ SELECT public.assign_member_role('org-r', 'org-r_owner-r', 'receptionist') $$,
  'P0001', 'cannot_change_owner', 'nobody reassigns the owner');
SELECT throws_ok($$ SELECT public.assign_member_role('org-r', 'org-r_mgr-r', 'receptionist') $$,
  'P0001', 'cannot_change_own_role', 'nobody reassigns themselves');

SELECT pg_temp.as_user('owner-r');
SELECT lives_ok($$ SELECT public.update_org_role('org-r', 'receptionist', 'Atendimento', NULL, '{"canManageCustomers": false}') $$,
  'the owner edits a default role');
SELECT lives_ok($$ SELECT public.restore_org_role('org-r', 'receptionist') $$, 'the owner restores it');
SELECT results_eq($$ SELECT name, permissions FROM public.org_roles WHERE org_id = 'org-r' AND id = 'receptionist' $$,
  $$ SELECT 'Recepção'::text, private.default_permissions('receptionist') $$, 'restore brings back name and flags');
SELECT throws_ok($$ SELECT public.restore_org_role('org-r', current_setting('test.caixa')) $$, 'P0001', 'not_a_default_role',
  'only default roles are restored');

SELECT * FROM finish();
ROLLBACK;
