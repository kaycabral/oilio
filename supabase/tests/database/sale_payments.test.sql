-- Sale payments (20270101900000_sale_payments.sql): a split payment closes
-- atomically with one cash movement per method, the cash received is kept for
-- the change on the NFC-e, wrong splits are refused, the note is stored, and
-- undoing reverses every movement of the close.
BEGIN;
SELECT plan(18);

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-sp', 'o@sp', 'Owner', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-sp', 'org-sp', 'Org SP', 'org-sp', 'barbershop', 'owner-sp', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-sp', 'org-sp_owner-sp', 'owner-sp', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-sp', 'unit-sp', 'Unit SP', 'unit-sp', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-sp', 'prod-sp', 'product', 'Prego', 1000, 'visible', true, 'unit-sp', false, now(), now());
INSERT INTO public.orders (org_id, id, unit_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org-sp', 'ord-split', 'unit-sp', 'open', 0, 3000, 3000,
   '[{"id":"i1","kind":"product","refId":"prod-sp","name":"Prego","quantity":3,"unitPriceCents":1000,"coverage":"sale","attributedUserId":"owner-sp"}]', now(), now()),
  ('org-sp', 'ord-bad', 'unit-sp', 'open', 0, 1000, 1000,
   '[{"id":"i1","kind":"product","refId":"prod-sp","name":"Prego","quantity":1,"unitPriceCents":1000,"coverage":"sale","attributedUserId":"owner-sp"}]', now(), now()),
  ('org-sp', 'ord-single', 'unit-sp', 'open', 0, 1000, 1000,
   '[{"id":"i1","kind":"product","refId":"prod-sp","name":"Prego","quantity":1,"unitPriceCents":1000,"coverage":"sale","attributedUserId":"owner-sp"}]', now(), now());

INSERT INTO public.orders (org_id, id, unit_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at)
SELECT 'org-sp', o.id, 'unit-sp', 'open', 0, o.total, o.total,
  jsonb_build_array(
    jsonb_build_object('id', 'i1', 'kind', 'product', 'refId', 'prod-sp', 'name', 'Prego', 'measureUnit', 'kg', 'quantity', o.q1, 'unitPriceCents', o.p1, 'coverage', 'sale', 'attributedUserId', 'owner-sp'),
    jsonb_build_object('id', 'i2', 'kind', 'product', 'refId', 'prod-sp', 'name', 'Prego', 'measureUnit', 'kg', 'quantity', o.q2, 'unitPriceCents', 101, 'coverage', 'sale', 'attributedUserId', 'owner-sp')),
  now(), now()
FROM (VALUES ('ord-half', 102, 0.5, 101, 0.5), ('ord-down', 38, 0.005, 1050, 0.33)) AS o(id, total, q1, p1, q2);

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner-sp');

SELECT throws_ok(
  $$SELECT public.close_order('org-sp', 'ord-bad', false, p_payments => '[{"method":"pix","amountCents":500}]')$$,
  'P0001', 'payments_do_not_match_total', 'a split that does not add up to the total is refused');
SELECT throws_ok(
  $$SELECT public.close_order('org-sp', 'ord-bad', false, p_payments => '[{"method":"boleto","amountCents":1000}]')$$,
  '22023', 'invalid_payments', 'an unknown method is refused');
SELECT throws_ok(
  $$SELECT public.close_order('org-sp', 'ord-bad', false, p_payments => '[{"method":"pix","amountCents":1000}]', p_cash_received_cents => 2000)$$,
  'P0001', 'cash_received_too_low', 'cash received without a cash part is refused');
SELECT throws_ok(
  $$SELECT public.close_order('org-sp', 'ord-bad', false, p_payments => '[{"method":"cash","amountCents":1000}]', p_cash_received_cents => 500)$$,
  'P0001', 'cash_received_too_low', 'cash received below the cash part is refused');

SELECT lives_ok(
  $$SELECT public.close_order('org-sp', 'ord-split', false,
    p_payments => '[{"method":"pix","amountCents":2000},{"method":"cash","amountCents":1000}]',
    p_cash_received_cents => 5000, p_invoice_note => '  Entregar na obra  ')$$,
  'a split payment closes the sale');
SELECT is((SELECT payment_method FROM public.orders WHERE id = 'ord-split'), 'pix', 'the first method is the main one');
SELECT is((SELECT payments FROM public.orders WHERE id = 'ord-split'),
  '[{"method":"pix","amountCents":2000},{"method":"cash","amountCents":1000}]'::jsonb, 'the split is stored');
SELECT is((SELECT cash_received_cents FROM public.orders WHERE id = 'ord-split'), 5000::bigint, 'the cash received is stored');
SELECT is((SELECT invoice_note FROM public.orders WHERE id = 'ord-split'), 'Entregar na obra', 'the note is stored trimmed');
SELECT results_eq(
  $$SELECT payment_method, amount_cents FROM public.cash_movements WHERE order_id = 'ord-split' AND kind = 'sale' ORDER BY payment_method$$,
  $$VALUES ('cash'::text, 1000::bigint), ('pix'::text, 2000::bigint)$$,
  'one cash movement per method');

SELECT lives_ok($$SELECT public.undo_close_order('org-sp', 'ord-split')$$, 'the close is undone');
SELECT results_eq(
  $$SELECT payment_method, amount_cents FROM public.cash_movements WHERE order_id = 'ord-split' AND kind = 'sale_reversal' ORDER BY payment_method$$,
  $$VALUES ('cash'::text, 1000::bigint), ('pix'::text, 2000::bigint)$$,
  'every movement of the close is reversed');

SELECT lives_ok($$SELECT public.close_order('org-sp', 'ord-single', false, p_payment_method => 'debit_card')$$,
  'a single method still closes as before');
SELECT is((SELECT payments FROM public.orders WHERE id = 'ord-single'),
  '[{"method":"debit_card","amountCents":1000}]'::jsonb, 'and records one payment for the total');

SELECT lives_ok($$SELECT public.close_order('org-sp', 'ord-half', false,
    p_payments => '[{"method":"pix","amountCents":50},{"method":"cash","amountCents":52}]')$$,
  'a split that adds up to the rounded lines closes a sale of fractional items');
SELECT is((SELECT total_cents FROM public.orders WHERE id = 'ord-half'), 102::bigint,
  'the total is the sum of the lines, each rounded to the cent');
SELECT lives_ok($$SELECT public.close_order('org-sp', 'ord-down', false, p_payment_method => 'cash')$$,
  'a single payment closes a sale whose lines round down');
SELECT is((SELECT sum(amount_cents) FROM public.cash_movements WHERE order_id = 'ord-down'), 38::numeric,
  'the cash entry is the total shown, not the rounded sum of raw lines');

SELECT * FROM finish();
ROLLBACK;
