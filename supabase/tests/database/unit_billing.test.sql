-- Per-unit billing (20261212100000_unit_billing.sql): members read their org's
-- unit billing, no app user writes it, a second active unit puts every unit
-- without a row on the grace clock, and a second org needs a paid unit.
BEGIN;
SELECT plan(12);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

CREATE FUNCTION pg_temp.add_unit(org text, unit text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at)
  VALUES (org, unit, unit, unit, 'America/Sao_Paulo', 'fixed', 'informal',
          '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', now(), now());
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now()),
  ('stranger', 's@t', 'Stranger', true, true, now(), now());

INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now()),
  ('other', 'other', 'Other', 'other', 'barbershop', 'stranger', '{}', now(), now());

INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('other', 'other_owner', 'stranger', 'owner', 'active', now(), private.default_permissions('owner'), now());

SELECT pg_temp.add_unit('org', 'u1');
SELECT is((SELECT count(*)::int FROM public.unit_billing WHERE org_id = 'org'), 0,
  'a single unit owes nothing');

SELECT pg_temp.add_unit('org', 'u2');
SELECT is((SELECT count(*)::int FROM public.unit_billing
           WHERE org_id = 'org' AND status = 'incomplete' AND payment_due_since IS NOT NULL), 2,
  'a second unit puts every unit on the grace clock');

UPDATE public.unit_billing
SET status = 'active', stripe_subscription_id = 'sub_u1', payment_due_since = NULL
WHERE org_id = 'org' AND unit_id = 'u1';
SELECT pg_temp.add_unit('org', 'u3');
SELECT is((SELECT status FROM public.unit_billing WHERE org_id = 'org' AND unit_id = 'u1'), 'active',
  'a new unit leaves a paid unit untouched');
SELECT is((SELECT status FROM public.unit_billing WHERE org_id = 'org' AND unit_id = 'u3'), 'incomplete',
  'a new unit of a multi-unit org owes its own payment');

SELECT throws_ok($$UPDATE public.unit_billing SET payment_due_since = NULL WHERE unit_id = 'u2'$$,
  '23514', NULL, 'an unpaid row always carries since when it is due');
SELECT throws_ok($$INSERT INTO public.unit_billing (org_id, unit_id, status, stripe_subscription_id)
                   VALUES ('org', 'u2', 'active', 'sub_u1')
                   ON CONFLICT (org_id, unit_id) DO UPDATE SET stripe_subscription_id = 'sub_u1'$$,
  '23505', NULL, 'a subscription pays for one unit only');

SELECT pg_temp.as_user('owner');
SET LOCAL ROLE authenticated;

SELECT is((SELECT count(*)::int FROM public.unit_billing), 3, 'a member reads the org unit billing');
SELECT throws_ok($$UPDATE public.unit_billing SET status = 'active' WHERE unit_id = 'u2'$$,
  '42501', NULL, 'the owner cannot mark a unit as paid');
SELECT throws_ok($$DELETE FROM public.unit_billing WHERE unit_id = 'u2'$$,
  '42501', NULL, 'the owner cannot erase a debt');
SELECT lives_ok($$SELECT public.create_org('Second', 'second', 'barbershop')$$,
  'an owner paying for a unit opens a second org');

RESET ROLE;
SELECT pg_temp.as_user('stranger');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.unit_billing), 0, 'another org sees no unit billing');
SELECT throws_ok($$SELECT public.create_org('Third', 'third', 'barbershop')$$,
  'P0001', 'second_org_requires_paid_plan', 'an owner paying for no unit cannot open a second org');

SELECT * FROM finish();
ROLLBACK;
