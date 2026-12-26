-- Customers per unit (20261204130000_customer_home_unit.sql): customer_ids_in_unit
-- lists the unit's own customers plus those not tied to any unit yet.
BEGIN;
SELECT plan(4);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now()),
  ('c-home1', 'c1@t', 'Home 1', true, true, now(), now()),
  ('c-home2', 'c2@t', 'Home 2', true, true, now(), now()),
  ('c-loose', 'c3@t', 'Loose', true, true, now(), now());

INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());

INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at)
SELECT 'org', v.id, v.id, v.id, 'America/Sao_Paulo', 'fixed', 'informal',
       '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', now(), now()
FROM (VALUES ('u1'), ('u2')) AS v(id);

INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at)
VALUES ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now());

INSERT INTO public.customers (org_id, id, user_id, home_unit_id, created_at, updated_at) VALUES
  ('org', 'home1', 'c-home1', 'u1', now(), now()),
  ('org', 'home2', 'c-home2', 'u2', now(), now()),
  ('org', 'loose', 'c-loose', NULL, now(), now());

SELECT pg_temp.as_user('owner');
SET LOCAL ROLE authenticated;

SELECT ok('home1' IN (SELECT public.customer_ids_in_unit('org', 'u1')), 'a customer is listed in their home unit');
SELECT ok('home2' NOT IN (SELECT public.customer_ids_in_unit('org', 'u1')), 'a customer of another unit is not listed');
SELECT ok('loose' IN (SELECT public.customer_ids_in_unit('org', 'u1')), 'a customer with no unit yet is listed in every unit');

RESET ROLE;
DELETE FROM public.units WHERE org_id = 'org' AND id = 'u2';
SELECT is((SELECT home_unit_id FROM public.customers WHERE id = 'home2'), NULL, 'deleting the home unit clears it');

SELECT * FROM finish();
ROLLBACK;
