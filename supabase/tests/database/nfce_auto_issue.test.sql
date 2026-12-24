-- Automatic NFC-e at checkout (20270112100000_nfce_auto_issue.sql).
BEGIN;
SELECT plan(6);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('clerk', 'c@t', 'Clerk', true, true, now(), now(), now()),
  ('other', 'x@t', 'Other', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now()),
  ('org-b', 'org-b', 'Org B', 'org-b', 'barbershop', 'other', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org', 'org_clerk', 'clerk', 'receptionist', 'active', now(), private.default_permissions('receptionist'), now()),
  ('org-b', 'org-b_other', 'other', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Loja', 'loja', 'America/Manaus', 'fixed', 'company',
   '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SET LOCAL ROLE service_role;
SELECT public.nfce_store_certificate('org', 'unit-a', 'UEZY', 'pass', '11222333000181', now() + interval '1 year');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT public.save_unit_nfce_settings('org', 'unit-a', true,
  '053456785', '1302603', 1, 1, NULL, NULL, '5102', '102', '49', '00', 0, 0, 0, '000', '000001', false);
SELECT is((SELECT auto_issue FROM public.unit_nfce_settings), false, 'automatic issue starts off');
SELECT lives_ok($$SELECT public.save_unit_nfce_retail('org', 'unit-a', 20000, 5::smallint, 'price', false, true)$$,
  'the owner turns automatic issue on');

SELECT pg_temp.act_as('clerk');
SELECT is((SELECT auto_issue FROM public.unit_nfce_settings WHERE unit_id = 'unit-a'), true,
  'the checkout reads the switch');
SELECT throws_ok($$SELECT public.save_unit_nfce_retail('org', 'unit-a', 20000, 5::smallint, 'price', false, false)$$,
  '42501', NULL, 'only who manages the unit changes it');

SELECT pg_temp.act_as('other');
SELECT is_empty($$SELECT auto_issue FROM public.unit_nfce_settings$$, 'another org never sees it');
SELECT throws_ok($$SELECT public.save_unit_nfce_retail('org', 'unit-a', 20000, 5::smallint, 'price', false, false)$$,
  '42501', NULL, 'nor changes it');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
