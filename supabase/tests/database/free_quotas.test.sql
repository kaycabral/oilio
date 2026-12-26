-- Free limits (20261215090000_free_quotas.sql): read from free_quotas, enforced
-- by the database for staff on any path, generous to the import (it brings
-- only what fits) and lifted for an org with a paid unit.
BEGIN;
SELECT plan(10);

INSERT INTO public.users (uid, email, display_name, email_verified, mobile, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, NULL, true, now(), now(), now()),
  ('stranger', 's@t', 'Stranger', true, NULL, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at)
VALUES ('org', 'u1', 'u1', 'u1', 'America/Sao_Paulo', 'appointment', 'informal',
  '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now());
UPDATE public.free_quotas SET max_count = 2 WHERE quota = 'customers';

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SET LOCAL ROLE anon;
SELECT is((SELECT max_count FROM public.free_quotas WHERE quota = 'customers'), 2, 'everyone reads the Free limits');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('stranger');
SELECT throws_ok($$SELECT public.customer_quota_left('org')$$, '42501', NULL, 'only members see what is left');

SELECT pg_temp.act_as('owner');
SELECT is(public.customer_quota_left('org'), 2, 'what is left follows the limit in free_quotas');
SELECT lives_ok($$SELECT public.register_customer('org', 'Ana', '5583911110001')$$, 'registers within the limit');
SELECT lives_ok($$SELECT public.register_customer('org', 'Bia', '5583911110002')$$, 'registers up to the limit');
SELECT throws_ok($$SELECT public.register_customer('org', 'Caio', '5583911110003')$$, '54000', NULL,
  'past the Free limit the database refuses the new customer');

RESET ROLE;
UPDATE public.free_quotas SET max_count = 3 WHERE quota = 'customers';
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
RESET ROLE;
INSERT INTO public.data_imports (org_id, id, source, entity, status, plan, summary, created_by)
VALUES ('org', 'imp', 'cashbarber', 'customers', 'preview', '[
  {"op":"create","externalId":"1","name":"Davi","mobile":"5583922220001","email":null,"birthDate":null,"taxId":null,"address":null},
  {"op":"create","externalId":"2","name":"Eva","mobile":"5583922220002","email":null,"birthDate":null,"taxId":null,"address":null}
]', '{}', 'owner');
SET LOCAL ROLE authenticated;
SELECT is(public.apply_customer_import('org', 'imp'),
  '{"created":1,"filled":0,"linked":0,"skipped":0,"overQuota":1}'::jsonb,
  'the import brings the first customers that fit and reports the rest');

RESET ROLE;
UPDATE public.customers SET deactivated_at = now() WHERE org_id = 'org' AND id IN (
  SELECT c.id FROM public.customers c JOIN public.users u ON u.uid = c.user_id WHERE u.display_name = 'Ana');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is(public.customer_quota_left('org'), 1, 'a deleted customer frees a place');

RESET ROLE;
INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org', 'u1');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is(public.customer_quota_left('org'), NULL::integer, 'an org with a paid unit has no customer limit');
SELECT lives_ok($$SELECT public.register_customer('org', 'Caio', '5583911110003')
  UNION ALL SELECT public.register_customer('org', 'Duda', '5583911110004')$$, 'a paid org registers past the Free limit');

SELECT * FROM finish();
ROLLBACK;
