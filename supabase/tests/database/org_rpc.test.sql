-- Org lifecycle functions (20261201190200_org_rpc.sql): onboarding, invite
-- acceptance and customer registration, called through the Data API roles.
BEGIN;
SELECT plan(46);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('founder', 'f@t', 'Founder', true, false, now(), now()),
  ('pro', 'p@t', 'Pro', true, false, now(), now()),
  ('late', 'l@t', 'Late', true, false, now(), now()),
  ('recep', 'r@t', 'Recep', true, false, now(), now()),
  ('desk', 'd@t', 'Desk', true, false, now(), now()),
  ('someone', 's@t', 'Someone', true, false, now(), now());

INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('taken', 'taken', 'Taken', 'barbearia', 'barbershop', 'someone', '{}', now(), now());

-- onboarding ---------------------------------------------------------------------
SELECT pg_temp.as_user('founder');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.create_org('Barbearia', 'barbearia', 'barbershop') $$,
  'a signed-in user creates an org');
SELECT results_eq($$ SELECT slug, owner_user_id FROM public.orgs WHERE owner_user_id = 'founder' $$,
  $$ VALUES ('barbearia-2', 'founder') $$, 'the slug skips taken ones');
SELECT results_eq($$ SELECT m.access_kind, m.status, (m.permissions ->> 'canManageBilling')::boolean
  FROM public.memberships m WHERE m.user_id = 'founder' $$,
  $$ VALUES ('owner', 'active', true) $$, 'the creator owns it with owner permissions');
SELECT results_eq($$ SELECT current_org_id = (SELECT org_id FROM public.orgs WHERE owner_user_id = 'founder')
  FROM public.users WHERE uid = 'founder' $$, $$ VALUES (true) $$, 'the new org becomes current');
SELECT throws_ok($$ SELECT public.create_org('Outra', 'outra', 'barbershop') $$, 'P0001',
  'second_org_requires_paid_plan', 'a free owner gets one org');
RESET ROLE;
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at)
SELECT org_id, 'founder-unit', 'Matriz', 'founder-unit', 'America/Sao_Paulo', 'fixed', 'informal',
       '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', now(), now()
FROM public.orgs WHERE owner_user_id = 'founder';
INSERT INTO public.unit_billing (org_id, unit_id, status, stripe_subscription_id)
SELECT org_id, 'founder-unit', 'active', 'sub_founder' FROM public.orgs WHERE owner_user_id = 'founder';
SELECT pg_temp.as_user('founder');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.create_org('Outra', 'outra', 'barbershop') $$,
  'a paid owner creates another org');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT public.create_org('Anon', 'anon', 'barbershop') $$, '42501', NULL,
  'anon cannot create orgs');
RESET ROLE;

-- invites --------------------------------------------------------------------------
INSERT INTO public.invites (org_id, id, access_kind, token_hash, expires_at, status, invited_by, created_at, updated_at)
SELECT o.org_id, v.id, v.role, encode(extensions.digest(v.token, 'sha256'), 'hex'), now() + v.ttl, 'pending',
       'founder', now(), now()
FROM public.orgs o,
     (VALUES ('inv-pro', 'member_operator', 'secret-pro', interval '1 day'),
             ('inv-old', 'receptionist', 'secret-old', interval '-1 day')) AS v(id, role, token, ttl)
WHERE o.slug = 'barbearia-2';
UPDATE public.invites SET mobile = '5511955554444', invitee_name = 'Nome do Convite' WHERE id = 'inv-pro';
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at)
SELECT o.org_id, v.id, v.name, v.id, 'America/Sao_Paulo', 'fixed', 'informal',
       '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A"}', '{}', '{}', now(), now()
FROM public.orgs o, (VALUES ('unit-inv', 'Invite'), ('unit-other', 'Other')) AS v(id, name)
WHERE o.slug = 'barbearia-2';
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, unit_id, public_visible, archived_at, created_at, updated_at)
SELECT o.org_id, v.id, 'service', v.id, 3000, 'visible', v.active, 30, v.units, true, v.archived, now(), now()
FROM public.orgs o,
     (VALUES ('svc-in', true, 'unit-inv', NULL::timestamptz),
             ('svc-off', false, 'unit-inv', NULL),
             ('svc-gone', true, 'unit-inv', now()),
             ('svc-elsewhere', true, 'unit-other', NULL)) AS v(id, active, units, archived)
WHERE o.slug = 'barbearia-2';
UPDATE public.invites SET unit_id = 'unit-inv' WHERE id = 'inv-pro';
INSERT INTO public.invites (org_id, id, access_kind, token_hash, expires_at, status, invited_by, unit_id, created_at, updated_at)
SELECT org_id, 'inv-desk', 'receptionist', encode(extensions.digest('secret-desk', 'sha256'), 'hex'), now() + interval '1 day',
       'pending', 'founder', 'unit-inv', now(), now()
FROM public.orgs WHERE slug = 'barbearia-2';
UPDATE public.users SET display_name = NULL WHERE uid = 'pro';
CREATE TEMP TABLE ids AS SELECT org_id AS org FROM public.orgs WHERE slug = 'barbearia-2';
GRANT SELECT ON ids TO anon, authenticated;

SET LOCAL ROLE anon;
SELECT results_eq($$ SELECT outcome, access_kind, org_name FROM public.invite_preview((SELECT org FROM ids), 'inv-pro', 'secret-pro') $$,
  $$ VALUES ('pending', 'member_operator', 'Barbearia') $$, 'the link previews the invite');
SELECT results_eq($$ SELECT outcome, access_kind FROM public.invite_preview((SELECT org FROM ids), 'inv-pro', 'wrong') $$,
  $$ VALUES ('invalid_token', NULL::text) $$, 'a wrong token reveals nothing');
SELECT throws_ok($$ SELECT * FROM public.accept_invite((SELECT org FROM ids), 'inv-pro', 'secret-pro') $$, '42501', NULL,
  'anon cannot accept');
RESET ROLE;

SELECT pg_temp.as_user('pro');
SET LOCAL ROLE authenticated;
SELECT results_eq($$ SELECT outcome FROM public.accept_invite((SELECT org FROM ids), 'inv-pro', 'wrong') $$,
  $$ VALUES ('invalid_token') $$, 'a wrong token is refused');
SELECT results_eq($$ SELECT outcome, access_kind FROM public.accept_invite((SELECT org FROM ids), 'inv-pro', 'secret-pro') $$,
  $$ VALUES ('accepted', 'member_operator') $$, 'a valid token is accepted');
SELECT results_eq($$ SELECT access_kind, status, (permissions ->> 'canBeBooked')::boolean FROM public.memberships
  WHERE user_id = 'pro' $$, $$ VALUES ('member_operator', 'active', true) $$,
  'the membership carries the invite role');
SELECT results_eq($$ SELECT count(*)::int FROM public.member_operations WHERE user_id = 'pro' $$,
  $$ VALUES (1) $$, 'a professional gets a member operation');
SELECT results_eq($$ SELECT unit_ids, catalog_service_ids FROM public.member_operations WHERE user_id = 'pro' $$,
  $$ VALUES ('["unit-inv"]'::jsonb, '["svc-in"]'::jsonb) $$,
  'the professional acts in the invite unit with its active services');
SELECT results_eq($$ SELECT access_unit_ids FROM public.memberships WHERE user_id = 'pro' $$,
  $$ VALUES ('["unit-inv"]'::jsonb) $$, 'a professional gets access to the invite unit');
SELECT results_eq($$ SELECT current_org_id = (SELECT org FROM ids) FROM public.users WHERE uid = 'pro' $$,
  $$ VALUES (true) $$, 'the org becomes current');

SELECT pg_temp.as_user('late');
SELECT results_eq($$ SELECT outcome FROM public.accept_invite((SELECT org FROM ids), 'inv-pro', 'secret-pro') $$,
  $$ VALUES ('used') $$, 'first accept wins');
SELECT results_eq($$ SELECT outcome FROM public.accept_invite((SELECT org FROM ids), 'inv-old', 'secret-old') $$,
  $$ VALUES ('expired') $$, 'an expired invite is refused');
SELECT is_empty($$ SELECT 1 FROM public.memberships WHERE user_id = 'late' $$, 'no membership from a refused invite');
SELECT pg_temp.as_user('desk');
SELECT results_eq($$ SELECT outcome FROM public.accept_invite((SELECT org FROM ids), 'inv-desk', 'secret-desk') $$,
  $$ VALUES ('accepted') $$, 'a receptionist accepts a unit invite');
SELECT results_eq($$ SELECT access_unit_ids FROM public.memberships WHERE user_id = 'desk' $$,
  $$ VALUES ('["unit-inv"]'::jsonb) $$, 'a receptionist gets access to the invite unit only');
RESET ROLE;
SELECT results_eq($$ SELECT status FROM public.invites WHERE id = 'inv-old' $$, $$ VALUES ('expired') $$,
  'the expired invite is flagged');

-- customers --------------------------------------------------------------------------
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at)
SELECT org, org || '_recep', 'recep', 'receptionist', 'active', now(),
       private.default_permissions('receptionist') || '{"canManageCustomers":false}', now()
FROM ids;

SELECT pg_temp.as_user('pro');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT * FROM public.register_customer((SELECT org FROM ids), 'Ana', '5511912345678') $$,
  '42501', NULL, 'without canManageCustomers nobody registers customers');
SELECT pg_temp.as_user('founder');
SELECT lives_ok($$ SELECT * FROM public.register_customer((SELECT org FROM ids), 'Ana', '5511912345678') $$,
  'a customer manager registers someone else');
SELECT results_eq($$ SELECT u.display_name, u.mobile FROM public.customers c JOIN public.users u ON u.uid = c.user_id $$,
  $$ VALUES ('Ana', '5511912345678') $$, 'the customer and their user exist');
SELECT throws_ok($$ SELECT * FROM public.register_customer((SELECT org FROM ids), 'Bia', '5511912345678') $$,
  '23505', NULL, 'a WhatsApp already registered in the org is refused');

SELECT pg_temp.as_user('late');
SELECT results_eq($$ SELECT created FROM public.join_org_as_customer((SELECT org FROM ids)) $$,
  $$ VALUES (true) $$, 'a visitor joins as a customer');
SELECT results_eq($$ SELECT created FROM public.join_org_as_customer((SELECT org FROM ids)) $$,
  $$ VALUES (false) $$, 'joining again is idempotent');

-- customer self-cancel -----------------------------------------------------------------
RESET ROLE;
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at)
SELECT org, 'unit-1', 'Centro', 'centro', 'America/Sao_Paulo', 'fixed', 'informal',
       '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A"}', '{}', '{}', now(), now()
FROM ids;
INSERT INTO public.subscriptions (org_id, id, unit_id, customer_id, customer_user_id, status, billing_cycle,
  cancel_at_period_end, past_due_cycles, past_due_threshold, plan, current_period, created_at, updated_at)
SELECT c.org_id, 'sub-1', 'unit-1', c.id, 'late', 'active', 'monthly', false, 0, 2, '{}', '{}', now(), now()
FROM public.customers c WHERE c.user_id = 'late';

SELECT pg_temp.as_user('pro');
SET LOCAL ROLE authenticated;
SELECT results_eq($$ SELECT public.cancel_own_subscription((SELECT org FROM ids), 'sub-1') $$,
  $$ VALUES (false) $$, 'nobody cancels someone else''s subscription');
SELECT pg_temp.as_user('late');
SELECT results_eq($$ SELECT public.cancel_own_subscription((SELECT org FROM ids), 'sub-1') $$,
  $$ VALUES (true) $$, 'a customer schedules the end of their own subscription');
SELECT results_eq($$ SELECT public.cancel_own_subscription((SELECT org FROM ids), 'sub-1') $$,
  $$ VALUES (false) $$, 'scheduling twice is refused');
RESET ROLE;
SELECT results_eq($$ SELECT cancel_at_period_end, cancellation_reason FROM public.subscriptions WHERE id = 'sub-1' $$,
  $$ VALUES (true, 'self_cancel') $$, 'the subscription ends at the period end');

-- walk-in numbers ---------------------------------------------------------------------
SELECT lives_ok($$ UPDATE public.users SET mobile = '5511912345678', claimed_at = now() WHERE uid = 'late' $$,
  'an account takes a number held only by an unclaimed customer');
SELECT lives_ok($$ UPDATE public.users SET mobile = '5511912345678', claimed_at = now() WHERE uid = 'pro' $$,
  'two accounts may share a number: the phone is contact data, not identity');
UPDATE public.users SET mobile = '5511955554444' WHERE uid = 'pro';
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at)
VALUES ('other', 'other', 'Other', 'outra', 'barbershop', 'founder', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at)
VALUES ('other', 'other_founder', 'founder', 'owner', 'active', now(), private.default_permissions('owner'), now());
SELECT pg_temp.as_user('founder');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT * FROM public.register_customer('other', 'Ana', '5511912345678') $$,
  'another establishment registers the same person');
RESET ROLE;

-- update_customer -------------------------------------------------------------------
SELECT pg_temp.as_user('founder');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT * FROM public.register_customer((SELECT org FROM ids), 'Bia', '5511900000002') $$,
  'a second walk-in customer is registered');
RESET ROLE;
CREATE TEMP TABLE cust AS
SELECT u.display_name AS name, c.id
FROM public.customers c JOIN public.users u ON u.uid = c.user_id
WHERE c.org_id = (SELECT org FROM ids);
GRANT SELECT ON cust TO authenticated;

SELECT pg_temp.as_user('founder');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.update_customer((SELECT org FROM ids), (SELECT id FROM cust WHERE name = 'Ana'),
  ' Ana Souza ', '5511900000001', '1990-05-10') $$,
  'a customer manager edits a customer without an account');
SELECT throws_ok($$ SELECT public.update_customer((SELECT org FROM ids), (SELECT id FROM cust WHERE name = 'Ana'),
  'Ana Souza', '5511900000002', NULL) $$,
  '23505', NULL, 'a WhatsApp of another customer in the org is refused');
SELECT throws_ok($$ SELECT public.update_customer((SELECT org FROM ids), (SELECT id FROM cust WHERE name = 'Late'),
  'Outro Nome', '5511900000003', NULL) $$,
  '42501', NULL, 'a customer with an account is never edited by the establishment');
SELECT throws_ok($$ SELECT public.update_customer((SELECT org FROM ids), 'missing', 'X Y', '5511900000004', NULL) $$,
  'P0002', NULL, 'an unknown customer is reported');
SELECT pg_temp.as_user('pro');
SELECT throws_ok($$ SELECT public.update_customer((SELECT org FROM ids), (SELECT id FROM cust WHERE name = 'Bia'),
  'Bia', '5511900000005', NULL) $$,
  '42501', NULL, 'without canManageCustomers nobody edits customers');
RESET ROLE;
SELECT results_eq($$ SELECT u.display_name, u.mobile, u.birth_date FROM public.users u
  JOIN public.customers c ON c.user_id = u.uid WHERE c.id = (SELECT id FROM cust WHERE name = 'Ana') $$,
  $$ VALUES ('Ana Souza', '5511900000001', '1990-05-10'::date) $$, 'the edit is stored, name trimmed');
SELECT results_eq($$ SELECT display_name FROM public.users WHERE uid = 'late' $$,
  $$ VALUES ('Late') $$, 'the account holder keeps their own data');
SELECT results_eq($$ SELECT completion_completed, mobile FROM public.users WHERE uid = 'pro' $$,
  $$ VALUES (true, '5511955554444') $$, 'accepting an invite completes the profile with the invited WhatsApp');
SELECT results_eq($$ SELECT display_name FROM public.users WHERE uid = 'pro' $$,
  $$ VALUES ('Nome do Convite') $$, 'a login without a name takes the name from the invite');

SELECT * FROM finish();
ROLLBACK;
