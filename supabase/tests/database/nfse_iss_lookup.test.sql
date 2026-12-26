-- ISS rate lookups (20270101700000_nfse_iss_rate_lookup.sql): managers of the
-- unit ask, fresh answers come from the cache, unavailable answers expire
-- fast, and only the service role writes the cache.
BEGIN;
SELECT plan(10);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('clerk', 'c@t', 'Clerk', true, true, now(), now(), now()),
  ('outsider', 'x@t', 'Outsider', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now()),
  ('other', 'other', 'Other', 'other', 'barbershop', 'outsider', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org', 'org_clerk', 'clerk', 'receptionist', 'active', now(), private.default_permissions('receptionist'), now()),
  ('other', 'other_owner', 'outsider', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Barbearia', 'barbearia', 'America/Manaus', 'fixed', 'company',
   '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SELECT throws_ok($$ INSERT INTO public.nfse_iss_rate_cache (city_ibge_code, national_code, result)
  VALUES ('1302603', '060101', '{"status":"found"}') $$,
  '23514', NULL, 'a found answer needs its rates');

SELECT public.nfse_iss_lookup_store('1302603', '060101',
  '{"status":"found","agreement":true,"rates":[{"municipalCode":"100","description":"Barbearia","rate":5}]}');
SELECT public.nfse_iss_lookup_store('1302603', '140101', '{"status":"unavailable"}');
UPDATE public.nfse_iss_rate_cache SET checked_at = now() - interval '11 minutes'
  WHERE national_code = '140101';

SELECT pg_temp.act_as('owner');
SET LOCAL ROLE authenticated;

SELECT is(public.nfse_iss_lookup_begin('org', 'unit-a', '1302603', '060101') -> 'rates' -> 0 ->> 'rate', '5',
  'a fresh cached answer comes back');
SELECT is(public.nfse_iss_lookup_begin('org', 'unit-a', '1302603', '140101'), NULL,
  'an old unavailable answer asks the function again');
SELECT is(public.nfse_iss_lookup_begin('org', 'unit-a', '3550308', '060101'), NULL,
  'a miss asks the function to look it up');
SELECT throws_ok($$ SELECT public.nfse_iss_lookup_begin('org', 'unit-a', '13026', '060101') $$,
  '22023', 'invalid_lookup', 'a malformed municipality is refused');
SELECT throws_ok($$ SELECT public.nfse_iss_lookup_begin('org', 'unit-z', '1302603', '060101') $$,
  'P0002', 'unit_not_found', 'an unknown unit is refused');
SELECT throws_ok($$ SELECT count(*) FROM public.nfse_iss_rate_cache $$, '42501', NULL,
  'members do not read the cache directly');
SELECT throws_ok($$ SELECT public.nfse_iss_lookup_store('1302603', '060101', '{"status":"not_found"}') $$,
  '42501', NULL, 'members do not write the cache');

SELECT pg_temp.act_as('clerk');
SELECT throws_ok($$ SELECT public.nfse_iss_lookup_begin('org', 'unit-a', '1302603', '060101') $$,
  '42501', 'not_allowed', 'a member who cannot manage the unit cannot ask');

SELECT pg_temp.act_as('outsider');
SELECT throws_ok($$ SELECT public.nfse_iss_lookup_begin('org', 'unit-a', '1302603', '060101') $$,
  '42501', 'not_allowed', 'another org cannot ask');

SELECT * FROM finish();
ROLLBACK;
