-- Order close / undo RPCs (20261201190000_finance_rpc.sql).
BEGIN;
SELECT plan(29);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-a', 'a@t', 'Owner A', true, false, now(), now()),
  ('pro-a', 'p@t', 'Pro A', true, false, now(), now()),
  ('client-c', 'c@t', 'Client C', true, false, now(), now());

INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-a', 'org-a', 'Org A', 'org-a', 'barbershop', 'owner-a', '{}', now(), now());

UPDATE public.org_roles SET permissions = permissions || '{"canCharge": true}'::jsonb
WHERE org_id = 'org-a' AND id = 'member_operator';

INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-a', 'org-a_owner-a', 'owner-a', 'owner', 'active', now(), '{}', now()),
  ('org-a', 'org-a_pro-a', 'pro-a', 'member_operator', 'active', now(), '{}', now());

INSERT INTO public.org_billing (org_id, id, tier, status, created_at, updated_at) VALUES
  ('org-a', 'org-a', 'pro', 'active', now(), now());

INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org-a', 'unit-a', 'Centro', 'centro', 'America/Sao_Paulo', 'fixed', 'informal',
   '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', now(), now());

INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-a', 'cust-c', 'client-c', now(), now());

INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_stock, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-a', 'prod-1', 'product', 'Pomada', 3000, 'visible', true, '{"unit-a":10}', 'unit-a', false, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-a', 'svc-1', 'service', 'Corte', 5000, 'visible', true, 30, 'unit-a', false, now(), now());

INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_stock, measure_unit, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-a', 'prod-sand', 'product', 'Areia média', 18000, 'visible', true, '{"unit-a":10}', 'm3', 'unit-a', false, now(), now());

INSERT INTO public.subscriptions (org_id, id, unit_id, customer_id, status, billing_cycle, cancel_at_period_end, past_due_cycles, past_due_threshold, plan, current_period, created_at, updated_at) VALUES
  ('org-a', 'sub-c', 'unit-a', 'cust-c', 'active', 'monthly', false, 0, 3,
   '{"usageLimit":{"kind":"count","quantity":4}}', '{"startAt":"2026-12-01","endAt":"2027-01-01","consumed":1}', now(), now());

INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org-a', 'ord-1', 'unit-a', 'cust-c', 'open', 500, 6000, 5500, '[
    {"id":"i1","kind":"product","refId":"prod-1","name":"Pomada","quantity":2,"unitPriceCents":3000,
     "commission":{"kind":"percentage","value":10},"attributedUserId":"pro-a","coverage":"sale"},
    {"id":"i2","kind":"service","refId":"svc-1","name":"Corte","quantity":1,"unitPriceCents":5000,
     "commission":{"kind":"fixed","value":700},"attributedUserId":"owner-a","coverage":"subscription","subscriptionId":"sub-c"}
  ]', now(), now());

SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT public.close_order('org-a', 'ord-1', true) $$, '42501', NULL,
  'anon cannot execute close_order');
RESET ROLE;

SELECT pg_temp.as_user('pro-a');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.close_order('org-a', 'ord-1', true, '{}', 'pix', 'sub-c') $$,
  '42501', 'order_not_owned', 'a member closes only orders attributed to them');
RESET ROLE;

SELECT pg_temp.as_user('owner-a');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.close_order('org-a', 'ord-1', true) $$,
  'P0001', 'payment_method_required', 'a sale needs a payment method');
SELECT is(public.close_order('org-a', 'ord-1', true, '{"pro-a":"Pro A"}', 'pix', 'sub-c'), 1,
  'commission accrues only for the sale item');
SELECT results_eq($$ SELECT status, subtotal_cents, total_cents, payment_method FROM public.orders WHERE id = 'ord-1' $$,
  $$ VALUES ('closed'::text, 6000::bigint, 5500::bigint, 'pix'::text) $$, 'order closed with totals from its items');
SELECT results_eq($$ SELECT attributed_member_name, amount_cents FROM public.commissions WHERE order_id = 'ord-1' $$,
  $$ VALUES ('Pro A'::text, 600::bigint) $$, 'percentage commission on the line total');
SELECT results_eq($$ SELECT kind, amount_cents FROM public.cash_movements WHERE order_id = 'ord-1' $$,
  $$ VALUES ('sale'::text, 5500::bigint) $$, 'sale movement records the total');
SELECT results_eq($$ SELECT (unit_stock ->> 'unit-a')::numeric FROM public.catalog_items WHERE id = 'prod-1' $$,
  $$ VALUES (8::numeric) $$, 'product stock is decremented');
SELECT results_eq($$ SELECT (current_period ->> 'consumed')::int FROM public.subscriptions WHERE id = 'sub-c' $$,
  $$ VALUES (2) $$, 'covered quantity is consumed from the subscription');
SELECT throws_ok($$ SELECT public.close_order('org-a', 'ord-1', true, '{}', 'pix') $$,
  'P0001', 'order_not_open', 'a closed order cannot be closed again');
RESET ROLE;

SELECT pg_temp.as_user('pro-a');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.undo_close_order('org-a', 'ord-1') $$,
  '42501', 'not_a_manager', 'only managers undo a close');
RESET ROLE;

SELECT pg_temp.as_user('owner-a');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.undo_close_order('org-a', 'ord-1') $$, 'the owner undoes the close');
SELECT results_eq($$ SELECT status, closed_at IS NULL, payment_method IS NULL FROM public.orders WHERE id = 'ord-1' $$,
  $$ VALUES ('open'::text, true, true) $$, 'order is open again');
SELECT is_empty($$ SELECT id FROM public.commissions WHERE order_id = 'ord-1' $$, 'commissions are removed');
SELECT results_eq($$ SELECT kind, amount_cents FROM public.cash_movements WHERE order_id = 'ord-1' ORDER BY direction $$,
  $$ VALUES ('sale'::text, 5500::bigint), ('sale_reversal'::text, 5500::bigint) $$, 'the sale is reversed');
SELECT results_eq($$ SELECT (unit_stock ->> 'unit-a')::numeric, (SELECT (current_period ->> 'consumed')::int FROM public.subscriptions WHERE id = 'sub-c')
  FROM public.catalog_items WHERE id = 'prod-1' $$,
  $$ VALUES (10::numeric, 1) $$, 'stock and subscription balance are restored');
SELECT throws_ok($$ SELECT public.undo_close_order('org-a', 'ord-1') $$,
  'P0001', 'order_not_closed', 'an open order cannot be undone');
RESET ROLE;

INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org-a', 'ord-sand', 'unit-a', NULL, 'open', 0, 45000, 45000, '[
    {"id":"s1","kind":"product","refId":"prod-sand","name":"Areia média","quantity":2.5,"measureUnit":"m3",
     "unitPriceCents":18000,"commission":{"kind":"percentage","value":10},"attributedUserId":"owner-a","coverage":"sale"}
  ]', now(), now());

SELECT throws_ok($$ UPDATE public.catalog_items SET measure_unit = 'barril' WHERE id = 'prod-sand' $$,
  '23514', NULL, 'measure unit is restricted to the known units');

SELECT pg_temp.as_user('owner-a');
SET LOCAL ROLE authenticated;
SELECT is(public.close_order('org-a', 'ord-sand', true, '{}', 'cash'), 1,
  'a decimal-quantity sale closes and accrues its commission');
SELECT results_eq($$ SELECT o.total_cents, c.amount_cents FROM public.orders o
  JOIN public.commissions c ON c.order_id = o.id WHERE o.id = 'ord-sand' $$,
  $$ VALUES (45000::bigint, 4500::bigint) $$, 'line total and commission use the decimal quantity');
SELECT results_eq($$ SELECT (unit_stock ->> 'unit-a')::numeric FROM public.catalog_items WHERE id = 'prod-sand' $$,
  $$ VALUES (7.5::numeric) $$, 'stock drops by the exact decimal quantity');
SELECT lives_ok($$ SELECT public.undo_close_order('org-a', 'ord-sand') $$, 'the decimal sale is undone');
RESET ROLE;

SELECT throws_ok($$ UPDATE public.orders SET discount_percent = 120 WHERE id = 'ord-1' $$,
  '23514', NULL, 'a percentage discount stays within 100');
SELECT lives_ok($$ UPDATE public.orders SET discount_percent = 7.5, discount_cents = 450, total_cents = 5550 WHERE id = 'ord-1' $$,
  'a fractional percentage discount is accepted');

INSERT INTO public.fixed_costs (org_id, id, unit_id, series_id, name, category, amount_cents, effective_from, created_at, updated_at) VALUES
  ('org-a', 'fc-1', 'unit-a', 'fc-1', 'Aluguel', 'expense_admin', 100000, '2026-01-01', now(), now());

SELECT pg_temp.as_user('owner-a');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.supersede_fixed_cost('org-a', 'fc-1', 'fc-2', 120000, '2026-06-01') $$,
  'a fixed cost is superseded');
SELECT results_eq($$ SELECT id, amount_cents, effective_to IS NULL FROM public.fixed_costs WHERE series_id = 'fc-1' ORDER BY effective_from $$,
  $$ VALUES ('fc-1'::text, 100000::bigint, false), ('fc-2'::text, 120000::bigint, true) $$,
  'the old period closes and the next opens in the same series');
SELECT throws_ok($$ SELECT public.supersede_fixed_cost('org-a', 'fc-1', 'fc-3', 1, '2026-09-01') $$,
  'P0001', 'fixed_cost_not_current', 'only the current period can be superseded');
RESET ROLE;

INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_stock, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-a', 'prod-low', 'product', 'Cera', 2000, 'visible', true, '{"unit-a":1}', 'unit-a', false, now(), now());
INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org-a', 'ord-low', 'unit-a', NULL, 'open', 0, 6000, 6000, '[
    {"id":"l1","kind":"product","refId":"prod-low","name":"Cera","quantity":3,"measureUnit":"un",
     "unitPriceCents":2000,"commission":null,"attributedUserId":"owner-a","coverage":"sale"}
  ]', now(), now());

SELECT pg_temp.as_user('owner-a');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.close_order('org-a', 'ord-low', false, '{}', 'cash') $$,
  'selling more than the counted stock never blocks the sale');
RESET ROLE;
SELECT results_eq($$ SELECT unit_stock FROM public.catalog_items WHERE id = 'prod-low' $$,
  $$ VALUES ('{"unit-a":-2}'::jsonb) $$, 'stock goes negative in the order unit instead of hiding the gap');

SELECT * FROM finish();
ROLLBACK;
