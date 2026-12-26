-- NFC-e cancel single flight (20261224120000_nfce_cancel_single_flight.sql):
-- a second cancel while the first is with SEFAZ is refused, so only one
-- event is sent; a rejection frees the document for a new attempt.
BEGIN;
SELECT plan(4);

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'other', 'owner', '{}', now(), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Loja', 'loja', 'America/Sao_Paulo', 'fixed', 'company',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now());
INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, payment_method, closed_at, created_at, updated_at) VALUES
  ('org', 'ord-1', 'unit-a', NULL, 'closed', 0, 0, 0, '[]', 'pix', now(), now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.fiscal_documents (org_id, id, unit_id, order_id, environment, series, number, status, created_by, access_key, protocol, xml, authorized_at)
  VALUES ('org', 'doc-1', 'unit-a', 'ord-1', 'homologation', 1, 1, 'authorized', 'owner',
    '11111111111111111111111111111111111111111111', '113260000000001', '<nfeProc/>', now());

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT lives_ok($$SELECT public.nfce_begin_cancel('org', 'doc-1')$$, 'the first cancel starts');
SELECT throws_ok($$SELECT public.nfce_begin_cancel('org', 'doc-1')$$, 'P0001', 'cancel_in_progress',
  'a second cancel while the first is with SEFAZ is refused');
RESET ROLE;

SELECT public.nfce_abort_cancel('org', 'doc-1');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT lives_ok($$SELECT public.nfce_begin_cancel('org', 'doc-1')$$, 'a rejection frees it for a new attempt');
RESET ROLE;

UPDATE public.fiscal_documents SET cancel_started_at = now() - interval '2 minutes' WHERE id = 'doc-1';
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT lives_ok($$SELECT public.nfce_begin_cancel('org', 'doc-1')$$, 'a lost answer frees it after 90 seconds');

SELECT * FROM finish();
ROLLBACK;
