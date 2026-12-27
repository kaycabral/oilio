-- Access model (20261201180100_access.sql): who reads and writes what,
-- through the Data API roles, with the identity from the JWT.
BEGIN;
SELECT plan(26);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

CREATE FUNCTION pg_temp.perms(over jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT '{"canHaveAgenda":false,"canManageOwnAgenda":false,"canCreateAppointment":true,"canCancelAppointment":true,
           "canManageCustomers":false,"canManageOperators":false,"canManageCatalog":false,"canViewFinancials":false,
           "canManagePlans":false,"canManageSubscriptions":false,"canManageBilling":false,"canBeBooked":false,"canCharge":true,
           "canEarnCommission":false}'::jsonb || over
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-a', 'a@t', 'Owner A', true, false, now(), now()),
  ('recep-a', 'r@t', 'Recep A', true, false, now(), now()),
  ('owner-b', 'b@t', 'Owner B', true, false, now(), now()),
  ('client-c', 'c@t', 'Client C', true, false, now(), now()),
  ('stranger', 's@t', 'Stranger', true, false, now(), now());

INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-a', 'org-a', 'Org A', 'org-a', 'barbershop', 'owner-a', '{}', now(), now()),
  ('org-b', 'org-b', 'Org B', 'org-b', 'barbershop', 'owner-b', '{}', now(), now());

INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-a', 'org-a_owner-a', 'owner-a', 'owner', 'active', now(), pg_temp.perms('{}'), now()),
  ('org-a', 'org-a_recep-a', 'recep-a', 'receptionist', 'active', now(), pg_temp.perms('{}'), now()),
  ('org-b', 'org-b_owner-b', 'owner-b', 'owner', 'active', now(), pg_temp.perms('{}'), now());

INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-a', 'cust-c', 'client-c', now(), now());

INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-a', 'unit-a', 'Unit A', 'unit-a', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now()),
  ('org-a', 'unit-a2', 'Unit A2', 'unit-a2', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now()),
  ('org-b', 'unit-b', 'Unit B', 'unit-b', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());

INSERT INTO public.categories (org_id, id, name, active, unit_ids, created_at, updated_at) VALUES
  ('org-a', 'cat-a', 'Cortes', true, '["unit-a"]', now(), now()),
  ('org-b', 'cat-b', 'Lavagem', true, '["unit-b"]', now(), now());

INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_id, public_visible, duration_minutes, required_resources, created_at, updated_at) VALUES
  ('org-a', 'svc-a', 'service', 'Corte', 5000, 'visible', true, 'unit-a', false, 30, '[]', now(), now()),
  ('org-a', 'svc-a2', 'service', 'Barba', 3000, 'visible', true, 'unit-a', false, 30, '[]', now(), now());

INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at) VALUES
  ('org-a', 'mo-a', 'owner-a', 'org-a_owner-a', '[]', '[]', now(), now());

INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id, customer_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot, created_at, updated_at) VALUES
  ('org-a', 'appt-c', 'unit-a', 'org-a_owner-a', 'mo-a', 'cust-c', 'svc-a', 'client-c', now() + interval '1 day', now() + interval '1 day 30 minutes', 'scheduled', 5000, 30, now(), now());

INSERT INTO public.goals (org_id, id, unit_id, period, type, target_cents, created_at, updated_at)
SELECT 'org-a', 'goal-a', 'unit-a', '2026-12', 'profit', 100, now(), now()
WHERE false;

-- owner of org A -------------------------------------------------------------
SELECT pg_temp.as_user('owner-a');
SET LOCAL ROLE authenticated;
SELECT results_eq($$ SELECT id FROM public.categories ORDER BY id $$, $$ VALUES ('cat-a') $$,
  'a member sees only their org');
SELECT results_eq($$ SELECT count(*)::int FROM public.orgs $$, $$ VALUES (1) $$,
  'a member sees only their org row');
SELECT lives_ok($$ INSERT INTO public.categories (org_id, id, name, active, unit_ids, created_at, updated_at)
  VALUES ('org-a', 'cat-a2', 'Barba', true, '["unit-a"]', now(), now()) $$, 'the owner manages the catalog');
SELECT throws_ok($$ INSERT INTO public.categories (org_id, id, name, active, unit_ids, created_at, updated_at)
  VALUES ('org-b', 'cat-x', 'Hijack', true, '["unit-b"]', now(), now()) $$, '42501', NULL,
  'nobody writes into another org');
SELECT is_empty($$ UPDATE public.categories SET name = 'x' WHERE id = 'cat-b' RETURNING id $$,
  'another org''s rows are invisible to updates');
SELECT results_eq($$ SELECT display_name FROM public.users ORDER BY uid $$,
  $$ VALUES ('Client C'), ('Owner A'), ('Recep A') $$, 'users visible: self, team and customers');
SELECT lives_ok($$ UPDATE public.memberships SET access_kind = 'manager' WHERE id = 'org-a_recep-a' $$,
  'the owner promotes a member');
SELECT is_empty($$ UPDATE public.memberships SET status = 'revoked' WHERE id = 'org-a_owner-a' RETURNING id $$,
  'nobody edits their own membership');

-- receptionist (no catalog/financial permissions) ------------------------------
RESET ROLE;
UPDATE public.memberships SET access_kind = 'receptionist' WHERE id = 'org-a_recep-a';
SELECT pg_temp.as_user('recep-a');
SET LOCAL ROLE authenticated;
SELECT isnt_empty($$ SELECT id FROM public.categories $$, 'a receptionist reads the catalog');
SELECT throws_ok($$ INSERT INTO public.categories (org_id, id, name, active, unit_ids, created_at, updated_at)
  VALUES ('org-a', 'cat-r', 'Nope', true, '["unit-a"]', now(), now()) $$, '42501', NULL,
  'without canManageCatalog the catalog is read-only');
SELECT is_empty($$ SELECT id FROM public.goals $$, 'without canViewFinancials goals are hidden');
SELECT throws_ok($$ INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at)
  VALUES ('org-a', 'org-a_stranger', 'stranger', 'owner', 'active', now(), '{}', now()) $$, '42501', NULL,
  'a receptionist cannot add members');
SELECT lives_ok($$ INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at)
  VALUES ('org-a', 'cust-new', 'stranger', now(), now()) $$, 'any member registers customers');

RESET ROLE;
UPDATE public.memberships SET permissions = pg_temp.perms('{"canManageOperators":true}') WHERE id = 'org-a_recep-a';
SELECT pg_temp.as_user('recep-a');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at)
  VALUES ('org-a', 'org-a_owner-b', 'owner-b', 'owner', 'active', now(), '{}', now()) $$, '42501', NULL,
  'only the owner grants the owner role');

-- client of org A (not a member) ------------------------------------------------
RESET ROLE;
SELECT pg_temp.as_user('client-c');
SET LOCAL ROLE authenticated;
SELECT is_empty($$ SELECT id FROM public.categories $$, 'a customer does not read org internals');
SELECT results_eq($$ SELECT id FROM public.customers $$, $$ VALUES ('cust-c') $$,
  'a customer reads their own customer record');
SELECT is_empty($$ SELECT id FROM public.orgs $$,
  'a customer does not read org rows (owner, contacts)');
SELECT is_empty($$ SELECT id FROM public.units $$,
  'a customer does not read unit rows (contact and tax data)');
SELECT results_eq($$ SELECT org_slug, unit_name, service_name FROM public.my_appointments() $$,
  $$ VALUES ('org-a'::text, 'Unit A'::text, 'Corte'::text) $$,
  'a customer reads their appointments with public labels only');
SELECT is_empty($$ SELECT id FROM public.member_operations $$,
  'a customer does not read member operations');
SELECT results_eq($$ SELECT uid FROM public.users $$, $$ VALUES ('client-c') $$,
  'a customer sees only their own user row');
SELECT is_empty($$ UPDATE public.users SET display_name = 'x' WHERE uid = 'owner-a' RETURNING uid $$,
  'a user cannot edit someone else');

-- stranger and anon ----------------------------------------------------------------
RESET ROLE;
SELECT pg_temp.as_user('stranger');
SET LOCAL ROLE authenticated;
SELECT is_empty($$ SELECT 1 FROM public.memberships $$, 'a stranger sees no memberships');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT results_eq($$ SELECT name FROM public.orgs ORDER BY name $$, $$ VALUES ('Org A'), ('Org B') $$,
  'anon reads public org profiles');
SELECT throws_ok($$ SELECT owner_user_id FROM public.orgs $$, '42501', NULL,
  'anon does not read private org columns');
SELECT throws_ok($$ SELECT 1 FROM public.users $$, '42501', NULL, 'anon reads no users');

SELECT * FROM finish();
ROLLBACK;
