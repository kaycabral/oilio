-- One-step sale cancel (20270107100000_one_step_sale_cancel.sql): a closed
-- sale is reverted and cancelled in one call, a live note still blocks it,
-- and whoever can void sales can also cancel the sale's NFC-e.
BEGIN;
SELECT plan(8);

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('voider', 'v@t', 'Voider', true, true, now(), now(), now()),
  ('clerk', 'c@t', 'Clerk', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'other', 'owner', '{}', now(), now());
INSERT INTO public.org_roles (org_id, id, name, permissions) VALUES
  ('org', 'desk-void', 'Recepção que cancela', '{"canManageCustomers": true, "canVoidSales": true}'),
  ('org', 'desk-none', 'Balcão sem cancelar', '{"canManageCustomers": true}');
INSERT INTO public.memberships (org_id, id, user_id, access_kind, role_id, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now()),
  ('org', 'org_voider', 'voider', 'receptionist', 'desk-void', 'active', now(), '{}', now()),
  ('org', 'org_clerk', 'clerk', 'receptionist', 'desk-none', 'active', now(), '{}', now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Loja', 'loja', 'America/Manaus', 'fixed', 'company',
   '{"postalCode":"69000000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now());
INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, payment_method, closed_at, created_at, updated_at) VALUES
  ('org', 'ord-1', 'unit-a', NULL, 'closed', 0, 1000, 1000, '[{"id":"i1","kind":"service","refId":"s","name":"Corte","quantity":1,"unitPriceCents":1000}]', 'pix', now(), now(), now()),
  ('org', 'ord-inv', 'unit-a', NULL, 'closed', 0, 1000, 1000, '[{"id":"i1","kind":"service","refId":"s","name":"Corte","quantity":1,"unitPriceCents":1000}]', 'pix', now(), now(), now());
INSERT INTO public.cash_movements (org_id, id, unit_id, kind, direction, amount_cents, payment_method, order_id, description, recorded_by_uid, created_at) VALUES
  ('org', 'cm-1', 'unit-a', 'sale', 'in', 1000, 'pix', 'ord-1', 'Venda', 'owner', now());
INSERT INTO public.fiscal_documents (org_id, id, unit_id, order_id, environment, series, number, status, created_by, access_key, protocol, xml, authorized_at)
  VALUES ('org', 'doc-1', 'unit-a', 'ord-inv', 'homologation', 1, 1, 'authorized', 'owner',
    '11111111111111111111111111111111111111111111', '113260000000001', '<nfeProc/>', now());

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('clerk');
SELECT throws_ok($$SELECT public.cancel_closed_order('org', 'ord-1')$$, '42501', NULL,
  'without the void permission the sale is not cancelled');
SELECT throws_ok($$SELECT public.nfce_begin_cancel('org', 'doc-1')$$, '42501', 'not_allowed',
  'nor its note');

SELECT pg_temp.act_as('voider');
SELECT lives_ok($$SELECT public.cancel_closed_order('org', 'ord-1')$$, 'a closed sale is cancelled in one call');
SELECT is((SELECT status FROM public.orders WHERE id = 'ord-1'), 'cancelled', 'and ends cancelled');
SELECT is((SELECT count(*)::int FROM public.cash_movements WHERE order_id = 'ord-1' AND kind = 'sale_reversal'), 1,
  'with the cash reversed');
SELECT throws_ok($$SELECT public.cancel_closed_order('org', 'ord-inv')$$, 'P0001', 'invoice_issued',
  'a live note keeps the sale');
SELECT is((SELECT status FROM public.orders WHERE id = 'ord-inv'), 'closed', 'which stays closed');
SELECT lives_ok($$SELECT public.nfce_begin_cancel('org', 'doc-1')$$,
  'whoever can void the sale can cancel its note');

SELECT * FROM finish();
ROLLBACK;
