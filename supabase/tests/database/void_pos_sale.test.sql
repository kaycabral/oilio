-- Checkout undo of an offline sale (20261223110000_void_pos_sale.sql): the
-- regular undo and the checkout undo share one engine; only members who can
-- charge reach the checkout undo, and a reference the server never saw is a
-- no-op.
BEGIN;
SELECT plan(11);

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
  ('org', 'ord-ok', 'unit-a', NULL, 'closed', 0, 0, 0, '[]', 'pix', now(), 'ref-ok-00001', now(), now()),
  ('org', 'ord-inv', 'unit-a', NULL, 'closed', 0, 0, 0, '[]', 'pix', now(), 'ref-inv-0001', now(), now()),
  ('org', 'ord-nfse', 'unit-a', NULL, 'closed', 0, 0, 0, '[]', 'pix', now(), 'ref-nfse-001', now(), now());
INSERT INTO public.unit_nfse_settings (org_id, unit_id) VALUES ('org', 'unit-a');
INSERT INTO public.nfse_documents (org_id, unit_id, order_id, environment, series, number, status, created_by)
  VALUES ('org', 'unit-a', 'ord-nfse', 'homologation', 1, 1, 'pending', 'owner');
INSERT INTO public.fiscal_documents (org_id, unit_id, order_id, environment, series, number, status, created_by)
  VALUES ('org', 'unit-a', 'ord-inv', 'homologation', 1, 1, 'pending', 'owner');

SELECT has_function('public', 'void_pos_sale', ARRAY['text', 'text'], 'the checkout undo exists');
SELECT ok(
  NOT has_function_privilege('authenticated', 'private.undo_closed_order(text, text, interval)', 'EXECUTE'),
  'the undo engine is not callable directly'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.void_pos_sale(text, text)', 'EXECUTE'),
  'anon cannot undo sales'
);

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT lives_ok($$SELECT public.void_pos_sale('org', 'never-seen-ref')$$, 'a sale the server never saw is a no-op');
SELECT lives_ok($$SELECT public.void_pos_sale('org', 'ref-ok-00001')$$, 'a recorded sale without invoice is undone');
SELECT is((SELECT status FROM public.orders WHERE id = 'ord-ok'), 'cancelled', 'and ends cancelled');
SELECT throws_ok($$SELECT public.void_pos_sale('org', 'ref-inv-0001')$$, 'P0001', 'invoice_issued', 'a sale with a live invoice is not undone at the checkout');
SELECT throws_ok($$SELECT public.undo_close_order('org', 'ord-inv')$$, 'P0001', 'invoice_issued', 'nor by the regular undo');
SELECT throws_ok($$SELECT public.void_pos_sale('org', 'ref-nfse-001')$$, 'P0001', 'invoice_issued', 'a service invoice (NFS-e) blocks the undo too');

SELECT pg_temp.act_as('stranger');
SELECT throws_ok($$SELECT public.void_pos_sale('org', 'never-seen-ref')$$, '42501', NULL, 'a non-member cannot undo');
SELECT throws_ok($$SELECT public.undo_close_order('org', 'missing')$$, '42501', NULL, 'the regular undo still asks for financial access');

SELECT * FROM finish();
ROLLBACK;
