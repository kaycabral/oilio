-- Google Business Profile per unit (20270204100000_google_business_profile.sql):
-- only the unit's managers connect, read and disconnect; the refresh token
-- lives in Vault and leaves it on disconnect; changes mark the sync pending.
BEGIN;
SELECT plan(22);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('gb-owner', 'o@t', 'Owner', true, true, now(), now()),
  ('gb-lead', 'l@t', 'Lead', true, true, now(), now()),
  ('gb-desk', 'd@t', 'Desk', true, true, now(), now()),
  ('gb-other', 'x@t', 'Other', true, true, now(), now());

INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('gb-org', 'gb-org', 'Org', 'gb-org', 'barbershop', 'gb-owner', '{}', now(), now()),
  ('gb-org2', 'gb-org2', 'Org 2', 'gb-org2', 'barbershop', 'gb-other', '{}', now(), now());

INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at)
SELECT v.org, v.id, v.id, v.id, 'America/Sao_Paulo', 'fixed', 'informal',
       '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', now(), now()
FROM (VALUES ('gb-org', 'gb-u1'), ('gb-org', 'gb-u2'), ('gb-org2', 'gb-x1')) AS v(org, id);

INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, access_unit_ids, updated_at)
SELECT v.org, v.org || '_' || v.uid, v.uid, v.role, 'active', now(), private.default_permissions(v.role), v.access, now()
FROM (VALUES ('gb-org', 'gb-owner', 'owner', NULL::jsonb),
             ('gb-org', 'gb-lead', 'manager', '["gb-u1"]'),
             ('gb-org', 'gb-desk', 'receptionist', '["gb-u1"]'),
             ('gb-org2', 'gb-other', 'owner', NULL)) AS v(org, uid, role, access);

SELECT has_table('public', 'unit_google_business', 'the connection table exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.unit_google_business'::regclass), 'RLS is on');
SELECT ok(NOT has_table_privilege('anon', 'public.unit_google_business', 'SELECT'), 'anon cannot read connections');
SELECT ok(NOT has_column_privilege('authenticated', 'public.unit_google_business', 'location_name', 'UPDATE'),
  'the app cannot point a connection at another location by hand');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('gb-desk');
SELECT throws_ok($$ SELECT public.start_google_business_connect('gb-u1') $$, '42501', NULL,
  'a receptionist cannot connect the unit');
SELECT pg_temp.as_user('gb-lead');
SELECT throws_ok($$ SELECT public.start_google_business_connect('gb-u2') $$, '42501', NULL,
  'a manager cannot connect a unit outside their access');
SELECT pg_temp.as_user('gb-other');
SELECT throws_ok($$ SELECT public.start_google_business_connect('gb-u1') $$, '42501', NULL,
  'another org cannot connect the unit');

SELECT pg_temp.as_user('gb-lead');
CREATE TEMP TABLE gb_state ON COMMIT DROP AS SELECT public.start_google_business_connect('gb-u1') AS state;
GRANT SELECT ON gb_state TO service_role;
SELECT throws_ok($$ SELECT public.google_business_complete_connect((SELECT state FROM gb_state), 'tok', '[]') $$,
  '42501', NULL, 'only service_role completes the OAuth grant');

RESET ROLE;
SET LOCAL ROLE service_role;
SELECT throws_ok($$ SELECT public.google_business_complete_connect('forged', 'tok', '[]') $$, '22023', NULL,
  'a forged state is refused');
SELECT is(
  public.google_business_complete_connect((SELECT state FROM gb_state), 'refresh-1',
    '[{"name":"locations/111","title":"Loja Centro"}]')->>'unitId',
  'gb-u1', 'the state binds the grant to the unit it was issued for');
SELECT throws_ok($$ SELECT public.google_business_complete_connect((SELECT state FROM gb_state), 'tok', '[]') $$,
  '22023', NULL, 'the state is single-use');
RESET ROLE;

SELECT is((SELECT s.decrypted_secret FROM private.google_business_tokens t JOIN vault.decrypted_secrets s ON s.id = t.secret_id
  WHERE t.unit_id = 'gb-u1'), 'refresh-1', 'the refresh token is kept in Vault');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('gb-desk');
SELECT is_empty($$ SELECT 1 FROM public.unit_google_business $$, 'a receptionist does not see the connection');
SELECT pg_temp.as_user('gb-lead');
SELECT is((SELECT status FROM public.unit_google_business WHERE unit_id = 'gb-u1'), 'choosing',
  'the manager sees the connection waiting for a location');
SELECT throws_ok($$ SELECT public.choose_google_business_location('gb-u1', 'locations/999') $$, '22023', NULL,
  'only a location the account manages can be chosen');
SELECT lives_ok($$ SELECT public.choose_google_business_location('gb-u1', 'locations/111') $$,
  'the manager picks the location');
SELECT ok((SELECT status = 'connected' AND sync_requested_at IS NOT NULL FROM public.unit_google_business WHERE unit_id = 'gb-u1'),
  'choosing the location connects and queues the first sync');
RESET ROLE;

UPDATE public.unit_google_business SET sync_requested_at = NULL WHERE unit_id = 'gb-u1';
UPDATE public.units SET mobile = '5511999990000' WHERE id = 'gb-u1';
SELECT ok((SELECT sync_requested_at IS NOT NULL FROM public.unit_google_business WHERE unit_id = 'gb-u1'),
  'a change to the unit queues a sync');

UPDATE public.unit_google_business SET sync_requested_at = NULL WHERE unit_id = 'gb-u1';
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('gb-lead');
UPDATE public.unit_google_business SET description = 'Barbearia no centro' WHERE unit_id = 'gb-u1';
RESET ROLE;
SELECT ok((SELECT sync_requested_at IS NOT NULL FROM public.unit_google_business WHERE unit_id = 'gb-u1'),
  'editing the description queues a sync');

SET LOCAL ROLE service_role;
SELECT is(jsonb_array_length(public.google_business_sync_take(10)), 1, 'the worker takes the pending connection');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('gb-lead');
SELECT lives_ok($$ SELECT public.disconnect_google_business('gb-u1') $$, 'the manager disconnects');
RESET ROLE;
SELECT is_empty($$ SELECT 1 FROM vault.secrets WHERE name LIKE 'google_business_gb-org_gb-u1_%' $$,
  'disconnecting deletes the refresh token from Vault');

SELECT * FROM finish();
ROLLBACK;
