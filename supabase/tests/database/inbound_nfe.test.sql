-- Notas de compra (20270103100000_inbound_nfe.sql): the switch starts off, the
-- distribution claim enforces the hour of wait and a single run per CNPJ,
-- documents and items are readable only by catalog managers of the org, writes
-- go through the service-role functions and ciência is asked by an owner or
-- manager only.
BEGIN;
SELECT plan(43);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

CREATE FUNCTION pg_temp.gz() RETURNS text LANGUAGE sql AS $$
  SELECT encode('\x1f8b0800000000000003'::bytea, 'base64')
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-in', 'o@in', 'Owner', true, false, now(), now()),
  ('mgr-in', 'm@in', 'Manager', true, false, now(), now()),
  ('rec-in', 'r@in', 'Reception', true, false, now(), now()),
  ('owner-out', 'o@out', 'Other', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-in', 'org-in', 'Org In', 'org-in', 'barbershop', 'owner-in', '{}', now(), now()),
  ('org-out', 'org-out', 'Org Out', 'org-out', 'barbershop', 'owner-out', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, role_id, status, joined_at, permissions, updated_at) VALUES
  ('org-in', 'org-in_owner-in', 'owner-in', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now()),
  ('org-in', 'org-in_mgr-in', 'mgr-in', 'manager', NULL, 'active', now(), private.default_permissions('manager'), now()),
  ('org-in', 'org-in_rec-in', 'rec-in', 'receptionist', NULL, 'active', now(), private.default_permissions('receptionist'), now()),
  ('org-out', 'org-out_owner-out', 'owner-out', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org-in', 'unit-in', 'Loja', 'loja', 'America/Manaus', 'fixed', 'company', '{}', '{}', '{}', now(), now()),
  ('org-out', 'unit-out', 'Loja', 'loja', 'America/Manaus', 'fixed', 'company', '{}', '{}', '{}', now(), now());
INSERT INTO public.org_features (org_id, feature) VALUES ('org-out', 'inbound_nfe');
INSERT INTO public.unit_nfce_settings (org_id, unit_id, certificate_secret_id) VALUES
  ('org-in', 'unit-in', gen_random_uuid()),
  ('org-out', 'unit-out', NULL);

SELECT is((SELECT inbound_nfe_enabled FROM public.unit_nfce_settings WHERE unit_id = 'unit-in'), false,
  'the download starts off');
SELECT is(public.inbound_dfe_claim('org-in', 'unit-in', '11222333000181')->>'status', 'disabled',
  'no claim while the switch is off');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('rec-in');
SELECT throws_ok($$ SELECT public.set_inbound_nfe_enabled('org-in', 'unit-in', true) $$,
  '42501', NULL, 'a receptionist cannot switch it on');
SELECT pg_temp.as_user('owner-out');
SELECT throws_ok($$ SELECT public.set_inbound_nfe_enabled('org-in', 'unit-in', true) $$,
  '42501', NULL, 'another org cannot switch it on');
SELECT throws_ok($$ SELECT public.set_inbound_nfe_enabled('org-out', 'unit-out', true) $$,
  'P0001', 'certificate_missing', 'a unit without certificate cannot switch it on');
SELECT pg_temp.as_user('owner-in');
SELECT throws_ok($$ SELECT public.authorize_inbound_nfe('org-in', 'unit-in') $$,
  'P0001', 'inbound_nfe_disabled', 'no manual sync while the switch is off');
SELECT throws_ok($$ SELECT public.set_inbound_nfe_enabled('org-in', 'unit-in', true) $$,
  'P0001', 'feature_disabled', 'not without the org feature flag');
SELECT throws_ok($$ INSERT INTO public.org_features (org_id, feature) VALUES ('org-in', 'inbound_nfe') $$,
  '42501', NULL, 'users cannot flag their own org');
RESET ROLE;
INSERT INTO public.org_features (org_id, feature) VALUES ('org-in', 'inbound_nfe');
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-in');
SELECT is((SELECT count(*)::int FROM public.org_features), 1, 'members read their org flags');
SELECT lives_ok($$ SELECT public.set_inbound_nfe_enabled('org-in', 'unit-in', true) $$,
  'the owner switches it on');
SELECT throws_ok($$ SELECT public.inbound_dfe_claim('org-in', 'unit-in', '11222333000181') $$,
  '42501', NULL, 'users cannot claim the distribution');
SELECT throws_ok($$ SELECT public.inbound_dfe_store('org-in', 'unit-in', '[]') $$,
  '42501', NULL, 'users cannot store documents');
SELECT throws_ok($$ INSERT INTO public.inbound_fiscal_documents (org_id, unit_id, access_key, nsu, kind, xml_gzip)
  VALUES ('org-in', 'unit-in', repeat('1', 44), repeat('0', 15), 'summary', '\x00') $$,
  '42501', NULL, 'users cannot write documents directly');
RESET ROLE;

SELECT is(public.inbound_dfe_claim('org-in', 'unit-in', '11222333000181')->>'status', 'ok',
  'the first claim gets the lease');
SELECT is(public.inbound_dfe_claim('org-in', 'unit-in', '11222333000181')->>'status', 'running',
  'a second run of the same CNPJ is refused while the lease holds');

SELECT is(public.inbound_dfe_store('org-in', 'unit-in', jsonb_build_array(
  jsonb_build_object('kind', 'summary', 'nsu', '000000000000001',
    'access_key', '13261299999999000191550010000001231000001235', 'xml_gzip', pg_temp.gz(),
    'issuer_cnpj', '99999999000191', 'issuer_name', 'Fornecedor', 'issued_at', '2026-12-20T10:00:00-04:00',
    'total_cents', 42998, 'situation', '1'),
  jsonb_build_object('kind', 'summary', 'nsu', '000000000000002',
    'access_key', '13261299999999000191550010000001241000001240', 'xml_gzip', pg_temp.gz(),
    'issuer_name', 'Fornecedor', 'total_cents', 100, 'situation', '1'),
  jsonb_build_object('kind', 'event', 'nsu', '000000000000003', 'event_type', '110111', 'sequence', 1,
    'access_key', '13261299999999000191550010000001241000001240', 'xml_gzip', pg_temp.gz()))), 3,
  'stores summaries and events');
SELECT is((SELECT sefaz_situation FROM public.inbound_fiscal_documents
  WHERE access_key = '13261299999999000191550010000001241000001240'), 'cancelled',
  'a cancellation event marks the document cancelled');

SELECT lives_ok($$ SELECT public.inbound_dfe_progress('org-in', 'unit-in', '000000000000003',
  '000000000000003', 138, 'ok', NULL, true, true) $$, 'progress records the drained queue');
SELECT is((SELECT ult_nsu FROM public.inbound_dfe_state WHERE unit_id = 'unit-in'), '000000000000003',
  'the last NSU advances');
SELECT ok((SELECT next_allowed_at > now() + interval '59 minutes' FROM public.inbound_dfe_state
  WHERE unit_id = 'unit-in'), 'a drained queue waits one hour');
SELECT is(public.inbound_dfe_claim('org-in', 'unit-in', '11222333000181')->>'status', 'wait',
  'no claim before next_allowed_at');
SELECT lives_ok($$ SELECT public.inbound_dfe_progress('org-in', 'unit-in', '000000000000001',
  NULL, 656, 'Consumo Indevido', NULL, false, true) $$, 'an older NSU is ignored');
SELECT is((SELECT ult_nsu FROM public.inbound_dfe_state WHERE unit_id = 'unit-in'), '000000000000003',
  'the last NSU never goes back');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('rec-in');
SELECT is((SELECT count(*)::int FROM public.inbound_fiscal_documents), 0,
  'a receptionist does not read purchase invoices');
SELECT throws_ok($$ SELECT public.authorize_inbound_nfe('org-in', 'unit-in') $$, '42501', NULL,
  'a receptionist cannot ask for a sync');
SELECT pg_temp.as_user('owner-out');
SELECT is((SELECT count(*)::int FROM public.inbound_fiscal_documents), 0,
  'another org reads nothing');
SELECT pg_temp.as_user('mgr-in');
SELECT is((SELECT count(*)::int FROM public.inbound_fiscal_documents), 2, 'a manager reads them');
SELECT throws_ok($$ SELECT xml_gzip FROM public.inbound_fiscal_documents $$, '42501', NULL,
  'the XML column is not exposed to users');
SELECT is(public.authorize_inbound_nfe('org-in', 'unit-in'), 'mgr-in', 'a manager may ask for a sync');
SELECT throws_ok($$ SELECT public.inbound_auto_manifest_claim('org-in', 'unit-in') $$, '42501', NULL,
  'users cannot register ciência');
SELECT is((SELECT inbound_nfe_auto_ciencia FROM public.unit_nfce_settings WHERE unit_id = 'unit-in'),
  true, 'automatic ciência is on by default');
RESET ROLE;

SELECT is(public.inbound_auto_manifest_claim('org-in', 'unit-in'), ARRAY['13261299999999000191550010000001231000001235'],
  'ciência is taken for the authorized summary, not for the cancelled one');
SELECT is(public.inbound_auto_manifest_claim('org-in', 'unit-in'), '{}'::text[],
  'a pending key is not sent twice');

SELECT public.inbound_manifest_finish('org-in', jsonb_build_array(jsonb_build_object(
  'access_key', '13261299999999000191550010000001231000001235', 'status', 'registered',
  'code', 135, 'message', 'Evento registrado', 'protocol', '991000000000001')));
SELECT is(public.inbound_pending_full_keys('org-in', 'unit-in', 20), ARRAY['13261299999999000191550010000001231000001235'],
  'a key with ciência and no XML yet is pending download');
SELECT is(public.inbound_manifested_keys('org-in', 'unit-in'),
  ARRAY['13261299999999000191550010000001231000001235'], 'the registered key is listed');

SELECT public.inbound_dfe_store('org-in', 'unit-in', jsonb_build_array(
  jsonb_build_object('kind', 'full', 'nsu', '000000000000004',
    'access_key', '13261299999999000191550010000001231000001235', 'xml_gzip', pg_temp.gz(),
    'issuer_name', 'Fornecedor Ltda', 'total_cents', 42998, 'situation', '1',
    'items', jsonb_build_array(
      jsonb_build_object('line', 1, 'code', 'A1', 'description', 'Oleo', 'gtin', '7891234567895',
        'ncm', '27101932', 'cest', '0600700', 'cfop', '5405', 'unit', 'UN', 'quantity', '12.0000',
        'unit_value', '32.5000000000', 'total_cents', 39000),
      jsonb_build_object('line', 2, 'code', 'B2', 'description', 'Filtro', 'gtin', 'SEM GTIN',
        'ncm', '84212300', 'cfop', '5102', 'unit', 'UN', 'quantity', '2', 'unit_value', '19.99',
        'total_cents', 3998)))));
SELECT public.inbound_dfe_store('org-in', 'unit-in', jsonb_build_array(
  jsonb_build_object('kind', 'summary', 'nsu', '000000000000005',
    'access_key', '13261299999999000191550010000001231000001235', 'xml_gzip', pg_temp.gz(),
    'issuer_name', 'Outro', 'total_cents', 1, 'situation', '1')));
SELECT is((SELECT kind || ':' || issuer_name FROM public.inbound_fiscal_documents
  WHERE access_key = '13261299999999000191550010000001231000001235'), 'full:Fornecedor Ltda',
  'a full document never goes back to a summary');
SELECT is(public.inbound_pending_full_keys('org-in', 'unit-in', 20), '{}'::text[],
  'nothing pending once the XML is in');
SELECT is((SELECT array_agg(coalesce(gtin, '-') ORDER BY line) FROM public.inbound_fiscal_document_items WHERE org_id = 'org-in'),
  ARRAY['7891234567895', '-'], 'items keep only valid GTINs');

SELECT public.inbound_dfe_store('org-in', 'unit-in', jsonb_build_array(
  jsonb_build_object('kind', 'summary', 'nsu', '000000000000006',
    'access_key', '13261299999999000191550010000001251000001256', 'xml_gzip', pg_temp.gz(),
    'issuer_name', 'Novo', 'total_cents', 5, 'situation', '1')));
UPDATE public.unit_nfce_settings SET inbound_nfe_auto_ciencia = false WHERE unit_id = 'unit-in';
SELECT is(public.inbound_auto_manifest_claim('org-in', 'unit-in'), '{}'::text[],
  'the internal override holds ciência off');
UPDATE public.unit_nfce_settings SET inbound_nfe_auto_ciencia = true WHERE unit_id = 'unit-in';
SELECT is(public.inbound_auto_manifest_claim('org-in', 'unit-in'),
  ARRAY['13261299999999000191550010000001251000001256'],
  'with it on, only new authorized summaries are taken');
SELECT is((SELECT manifest_requested_by FROM public.inbound_fiscal_documents
  WHERE access_key = '13261299999999000191550010000001251000001256'), 'auto',
  'recorded as automatic');
SELECT is(public.inbound_auto_manifest_claim('org-in', 'unit-in'), '{}'::text[],
  'a pending key is not taken again');

DELETE FROM public.org_features WHERE org_id = 'org-in';
SELECT is(public.inbound_dfe_claim('org-in', 'unit-in', '11222333000181')->>'status', 'disabled',
  'removing the org flag stops the sync even with the unit switch on');

SELECT * FROM finish();
ROLLBACK;
