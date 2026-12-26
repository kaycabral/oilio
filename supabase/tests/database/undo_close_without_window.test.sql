-- Undo without a time limit (20270101900000_undo_close_without_window.sql):
-- a sale closed days ago can still be undone; a live invoice still blocks it.
BEGIN;
SELECT plan(4);

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('stranger', 's@t', 'Stranger', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'other', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Loja', 'loja', 'America/Sao_Paulo', 'fixed', 'company',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now());
INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, payment_method, closed_at, client_ref, created_at, updated_at) VALUES
  ('org', 'ord-old', 'unit-a', NULL, 'closed', 0, 0, 0, '[]', 'pix', now() - interval '3 days', 'ref-old-0001', now() - interval '3 days', now()),
  ('org', 'ord-inv', 'unit-a', NULL, 'closed', 0, 0, 0, '[]', 'pix', now() - interval '3 days', 'ref-inv-0001', now() - interval '3 days', now());
INSERT INTO public.fiscal_documents (org_id, unit_id, order_id, environment, series, number, status, created_by)
  VALUES ('org', 'unit-a', 'ord-inv', 'homologation', 1, 1, 'pending', 'owner');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT lives_ok($$SELECT public.undo_close_order('org', 'ord-old')$$, 'a sale closed days ago is undone');
SELECT is((SELECT status FROM public.orders WHERE id = 'ord-old'), 'open', 'and reopens');
SELECT throws_ok($$SELECT public.undo_close_order('org', 'ord-inv')$$, 'P0001', 'invoice_issued', 'a live invoice still blocks an old sale');

SELECT pg_temp.act_as('stranger');
SELECT throws_ok($$SELECT public.undo_close_order('org', 'ord-old')$$, '42501', NULL, 'financial access is still required');

SELECT * FROM finish();
ROLLBACK;
