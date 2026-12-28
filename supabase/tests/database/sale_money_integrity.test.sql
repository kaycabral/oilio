-- The money of a sale adds up (20270210100000_sale_money_integrity.sql).
BEGIN;
SELECT plan(22);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-i', 'o@i', 'Owner', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-i', 'org-i', 'Org I', 'org-i', 'barbershop', 'owner-i', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-i', 'org-i_owner-i', 'owner-i', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-i', 'unit-i', 'Unit I', 'unit-i', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());

CREATE FUNCTION pg_temp.sell(p_id text, p_items jsonb, p_subtotal bigint, p_discount bigint, p_total bigint,
  p_percent numeric DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.orders (org_id, id, unit_id, status, discount_cents, discount_percent, subtotal_cents, total_cents, items, created_at)
  VALUES ('org-i', p_id, 'unit-i', 'open', p_discount, p_percent, p_subtotal, p_total, p_items, now());
$$;
CREATE FUNCTION pg_temp.line(p_quantity numeric, p_price bigint, p_more jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_array(jsonb_build_object('id', 'i1', 'kind', 'product', 'refId', 'p', 'name', 'Queijo',
    'quantity', p_quantity, 'unitPriceCents', p_price, 'attributedUserId', 'owner-i') || p_more);
$$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-i');

SELECT lives_ok($$ SELECT pg_temp.sell('kg', pg_temp.line(0.384, 12990), 4988, 0, 4988) $$, 'a sale that adds up is saved');
SELECT is((SELECT items -> 0 -> 'totalCents' FROM public.orders WHERE id = 'kg'), '4988'::jsonb,
  'and its line keeps the total');
SELECT lives_ok($$ SELECT pg_temp.sell('label', pg_temp.line(0.384, 12990, '{"labelTotalCents": 4990}'), 4990, 0, 4990) $$,
  'a scale label is worth its printed price');
SELECT lives_ok($$ SELECT pg_temp.sell('sent', pg_temp.line(0.384, 12990, '{"totalCents": 4988}'), 4988, 499, 4489, 10) $$,
  'the right line total and percentage are accepted');
SELECT lives_ok($$ SELECT pg_temp.sell('plan', pg_temp.line(1, 5000, '{"coverage": "subscription"}'), 0, 0, 0) $$,
  'a line covered by a plan charges nothing');

SELECT throws_ok($$ SELECT pg_temp.sell('x', pg_temp.line(0.384, 12990, '{"totalCents": 4987}'), 4987, 0, 4987) $$,
  '23514', 'order_line_total_mismatch', 'a line total that is not its price is refused');
SELECT throws_ok($$ SELECT pg_temp.sell('x', pg_temp.line(1, 1000), 999, 0, 999) $$,
  '23514', NULL, 'so is a subtotal that is not the sum of the lines');
SELECT throws_ok($$ SELECT pg_temp.sell('x', pg_temp.line(1, 1000), 1000, 100, 1000) $$,
  '23514', NULL, 'a total that ignores the discount');
SELECT throws_ok($$ SELECT pg_temp.sell('x', pg_temp.line(1, 1000), 1000, 1001, 0) $$,
  '23514', NULL, 'a discount above the subtotal');
SELECT throws_ok($$ SELECT pg_temp.sell('x', pg_temp.line(1, 1000), 1000, 99, 901, 10) $$,
  '23514', NULL, 'and a discount that is not its percentage');
SELECT throws_ok($$ SELECT pg_temp.sell('x', pg_temp.line(-1, 1000), -1000, 0, 0) $$,
  '23514', 'invalid_order_items', 'a line needs a positive quantity');
SELECT throws_ok($$ SELECT pg_temp.sell('x', '[{"id": "i1"}]', 0, 0, 0) $$,
  '23514', 'invalid_order_items', 'and a price');
SELECT throws_ok($$ UPDATE public.orders SET items = pg_temp.line(2, 1000) WHERE id = 'kg' $$,
  '23514', NULL, 'changing the lines without the totals is refused');

SELECT throws_ok($$ SELECT public.close_order('org-i', 'label', false, p_payment_method => 'pix', p_expected_total_cents => 4988) $$,
  'P0001', 'order_total_changed', 'the close refuses a total other than the one on screen');
SELECT is((SELECT status FROM public.orders WHERE id = 'label'), 'open', 'and the sale stays open');
SELECT lives_ok($$ SELECT public.close_order('org-i', 'label', false, p_payment_method => 'pix', p_expected_total_cents => 4990) $$,
  'the total on screen closes the sale');
SELECT lives_ok($$ SELECT public.close_order('org-i', 'sent', false, p_payment_method => 'pix') $$,
  'a caller without the total on screen still closes');
SELECT is((SELECT sum(amount_cents)::bigint FROM public.cash_movements WHERE order_id IN ('label', 'sent')), 9479::bigint,
  'the cash book gets the totals');
RESET ROLE;

SELECT throws_ok($$ UPDATE public.orders SET payments = '[{"method": "pix", "amountCents": 1}]' WHERE id = 'label' $$,
  '23514', NULL, 'payments other than the total are refused, whoever writes them');
SELECT throws_ok($$ UPDATE public.orders SET payment_method = NULL WHERE id = 'label' $$,
  '23514', NULL, 'so is a charged sale without a payment method');
SELECT throws_ok($$ UPDATE public.orders SET total_cents = 1 WHERE id = 'label' $$,
  '23514', NULL, 'and another total on a closed sale');
SELECT is((SELECT count(*)::int FROM pg_proc WHERE proname = 'close_order'), 1, 'there is one close_order');

SELECT * FROM finish();
ROLLBACK;
