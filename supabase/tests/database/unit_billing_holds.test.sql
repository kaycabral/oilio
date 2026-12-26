-- Billing holds (20261207110000_unit_billing_holds.sql): members read their
-- org's holds; no app user can create, change or remove one.
BEGIN;
SELECT plan(5);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now()),
  ('stranger', 's@t', 'Stranger', true, true, now(), now());

INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now()),
  ('other', 'other', 'Other', 'other', 'barbershop', 'stranger', '{}', now(), now());

INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at)
SELECT 'org', v.id, v.id, v.id, 'America/Sao_Paulo', 'fixed', 'informal',
       '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', now(), now()
FROM (VALUES ('u1'), ('u2')) AS v(id);

INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('other', 'other_owner', 'stranger', 'owner', 'active', now(), private.default_permissions('owner'), now());

INSERT INTO public.unit_billing_holds (org_id, unit_id, reason) VALUES ('org', 'u2', 'onboarding');

SELECT pg_temp.as_user('owner');
SET LOCAL ROLE authenticated;

SELECT is((SELECT count(*)::int FROM public.unit_billing_holds), 1, 'a member reads the org holds');
SELECT throws_ok($$INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org', 'u1')$$,
  '42501', NULL, 'the owner cannot hold a unit');
SELECT throws_ok($$DELETE FROM public.unit_billing_holds WHERE unit_id = 'u2'$$,
  '42501', NULL, 'the owner cannot release a hold');

RESET ROLE;
SELECT pg_temp.as_user('stranger');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.unit_billing_holds), 0, 'another org sees no holds');

RESET ROLE;
DELETE FROM public.units WHERE org_id = 'org' AND id = 'u2';
SELECT is((SELECT count(*)::int FROM public.unit_billing_holds), 0, 'deleting the unit drops its hold');

SELECT * FROM finish();
ROLLBACK;
