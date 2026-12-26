-- Consulta cadastro (20261231400000_nfce_registry_check.sql): only the service
-- records the lookup, an empty IE is filled with the enabled one found, a
-- typed IE is never overwritten and members read the result.
BEGIN;
SELECT plan(10);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Loja', 'loja', 'America/Manaus', 'fixed', 'company',
   '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now()),
  ('org', 'unit-b', 'Filial', 'filial', 'America/Manaus', 'fixed', 'company',
   '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua B","number":"2","complement":null}',
   '{}', '{"taxId":"11222333000262","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.nfce_record_registry('org', 'unit-a',
  '{"status":"found","checkedAt":"2026-12-16T12:00:00Z","stateRegistration":"041234561","enabled":true}')$$,
  '42501', NULL, 'a member cannot record the lookup');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT lives_ok($$SELECT public.nfce_record_registry('org', 'unit-a',
  '{"status":"found","checkedAt":"2026-12-16T12:00:00Z","stateRegistration":"041234561","enabled":true,"taxRegime":"SIMPLES NACIONAL","name":"ACME"}')$$,
  'the service records the lookup of a unit without settings yet');
SELECT is((SELECT state_registration FROM public.unit_nfce_settings WHERE unit_id = 'unit-a'),
  '041234561', 'an empty IE is filled with the enabled one found');

SELECT lives_ok($$SELECT public.nfce_record_registry('org', 'unit-a',
  '{"status":"found","checkedAt":"2026-12-17T12:00:00Z","stateRegistration":"049999990","enabled":true}')$$,
  'a later lookup is recorded too');
SELECT is((SELECT state_registration FROM public.unit_nfce_settings WHERE unit_id = 'unit-a'),
  '041234561', 'an IE already set is never overwritten');
SELECT is((SELECT registry_check ->> 'stateRegistration' FROM public.unit_nfce_settings
  WHERE unit_id = 'unit-a'), '049999990', 'the divergent answer is kept for the app to flag');

SELECT lives_ok($$SELECT public.nfce_record_registry('org', 'unit-b',
  '{"status":"found","checkedAt":"2026-12-16T12:00:00Z","stateRegistration":"041111110","enabled":false}')$$,
  'a closed registration is recorded');
SELECT is((SELECT state_registration FROM public.unit_nfce_settings WHERE unit_id = 'unit-b'),
  NULL, 'a closed registration does not fill the IE');
SELECT throws_ok($$SELECT public.nfce_record_registry('org', 'unit-b', '{"status":"maybe","checkedAt":"x"}')$$,
  '23514', NULL, 'an unknown status is refused');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT is((SELECT registry_check ->> 'status' FROM public.unit_nfce_settings WHERE unit_id = 'unit-b'),
  'found', 'members read the recorded lookup');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
