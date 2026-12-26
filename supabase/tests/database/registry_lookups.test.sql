-- Registry lookups (20270101600000_fiscal_registry_lookups.sql): members ask,
-- fresh answers come from the cache, misses are rate-limited per org, only
-- the service role writes the cache, and DIFAL rates are maintained data.
BEGIN;
SELECT plan(11);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('stranger', 's@t', 'Stranger', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SELECT is((SELECT internal_rate FROM public.difal_state_rates WHERE state = 'AL'), 20.5::numeric(7, 4),
  'AL modal rate is 20.5%');
SELECT is((SELECT internal_rate + fcp_rate FROM public.difal_state_rates WHERE state = 'SE'), 20::numeric(7, 4),
  'SE charges 19% plus 1% FECP');

SELECT throws_ok($$ INSERT INTO public.company_registry_cache (cnpj, state, result)
  VALUES ('11222333000181', 'AM', '{"status":"found","stateRegistration":"x","enabled":true}') $$,
  '23514', NULL, 'a found answer needs a numeric IE');

SELECT public.registry_lookup_store('11222333000181', 'AM',
  '{"status":"found","stateRegistration":"041234567","enabled":true,"taxRegime":null,"name":"X"}');

SELECT pg_temp.act_as('owner');
SET LOCAL ROLE authenticated;

SELECT is(public.registry_lookup_begin('org', '11222333000181', 'AM') ->> 'stateRegistration', '041234567',
  'a fresh cached answer comes back');
SELECT is(public.registry_lookup_begin('org', '99888777000166', 'AM'), NULL,
  'a miss asks the function to look it up');
SELECT throws_ok($$ SELECT public.registry_lookup_begin('org', '123', 'AM') $$, '22023', 'invalid_lookup',
  'a malformed CNPJ is refused');
SELECT throws_ok($$ SELECT count(*) FROM public.company_registry_cache $$, '42501', NULL,
  'members do not read the cache directly');
SELECT throws_ok($$ SELECT public.registry_lookup_store('11222333000181', 'AM', '{"status":"not_found"}') $$,
  '42501', NULL, 'members do not write the cache');

SELECT public.registry_lookup_begin('org', lpad(n::text, 14, '5'), 'SP') FROM generate_series(1, 19) n;
SELECT throws_ok($$ SELECT public.registry_lookup_begin('org', '44333222000111', 'SP') $$,
  'P0001', 'rate_limited', 'the 21st miss in an hour is refused');
SELECT lives_ok($$ SELECT public.registry_lookup_begin('org', '11222333000181', 'AM') $$,
  'cached answers are not rate-limited');

SELECT pg_temp.act_as('stranger');
SELECT throws_ok($$ SELECT public.registry_lookup_begin('org', '11222333000181', 'AM') $$, '42501', 'not_allowed',
  'a non-member cannot ask');

SELECT * FROM finish();
ROLLBACK;
