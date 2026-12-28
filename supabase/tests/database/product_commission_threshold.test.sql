-- Product commission only from a sale value (20270130100000_product_commission_threshold.sql):
-- the line snapshots the product minimum; close_order accrues the product
-- commission only when the line total (price x quantity) reaches it, and the
-- professional's own service rule keeps its precedence on services.
BEGIN;
SELECT plan(14);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-t', 'o@t', 'Owner', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-t', 'org-t', 'Org T', 'org-t', 'barbershop', 'owner-t', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-t', 'org-t_owner-t', 'owner-t', 'owner', 'active', now(), '{}', now());
INSERT INTO public.org_billing (org_id, id, tier, status, created_at, updated_at) VALUES
  ('org-t', 'org-t', 'pro', 'active', now(), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org-t', 'unit-t', 'Centro', 'centro-t', 'America/Sao_Paulo', 'fixed', 'informal', '{}', '{}', '{}', now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_stock, commission, commission_min_total_cents, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-t', 'prod-t', 'product', 'Pomada', 2500, 'visible', true, '{"unit-t":10}', '{"kind":"percentage","value":10}', 5000, 'unit-t', false, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, commission, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-t', 'svc-t', 'service', 'Corte', 10000, 'visible', true, 30, '{"kind":"percentage","value":40}', 'unit-t', false, now(), now());

INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org-t', 'ord-t', 'unit-t', NULL, 'open', 0, 32490, 32490, '[
    {"id":"below","kind":"product","refId":"prod-t","name":"Pomada","quantity":1,"unitPriceCents":2500,
     "commission":{"kind":"percentage","value":10},"commissionMinTotalCents":5000,"attributedUserId":"owner-t","coverage":"sale"},
    {"id":"at","kind":"product","refId":"prod-t","name":"Pomada","quantity":2,"unitPriceCents":2500,
     "commission":{"kind":"percentage","value":10},"commissionMinTotalCents":5000,"attributedUserId":"owner-t","coverage":"sale"},
    {"id":"above","kind":"product","refId":"prod-t","name":"Pomada","quantity":3,"unitPriceCents":2500,
     "commission":{"kind":"fixed","value":700},"commissionMinTotalCents":5000,"attributedUserId":"owner-t","coverage":"sale"},
    {"id":"legacy","kind":"product","refId":"prod-t","name":"Pomada","quantity":1,"unitPriceCents":2500,
     "commission":{"kind":"percentage","value":10},"attributedUserId":"owner-t","coverage":"sale"},
    {"id":"svc","kind":"service","refId":"svc-t","name":"Corte","quantity":1,"unitPriceCents":10000,
     "commission":{"kind":"percentage","value":40},"attributedUserId":"owner-t","coverage":"sale"},
    {"id":"label","kind":"product","refId":"prod-t","name":"Queijo","quantity":0.384,"unitPriceCents":12990,"labelTotalCents":4990,
     "commission":{"kind":"percentage","value":10},"attributedUserId":"owner-t","coverage":"sale"}
  ]', now(), now());

SELECT throws_ok(
  $$ UPDATE public.catalog_items SET commission_min_total_cents = 0 WHERE id = 'prod-t' $$,
  '23514', NULL, 'a zero minimum is refused (blank means always)'
);
SELECT throws_ok(
  $$ UPDATE public.catalog_items SET commission_min_total_cents = 1000 WHERE id = 'svc-t' $$,
  '23514', NULL, 'only a product takes a minimum'
);
SELECT ok(
  has_column_privilege('service_role', 'public.catalog_items', 'commission_min_total_cents', 'UPDATE'),
  'service_role writes the minimum'
);

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-t');

SELECT lives_ok(
  $$ UPDATE public.catalog_items SET commission_min_total_cents = 9000 WHERE org_id = 'org-t' AND id = 'prod-t' $$,
  'the owner edits the product minimum after the sale'
);
SELECT is(public.close_order('org-t', 'ord-t', true, '{}', 'pix'), 5,
  'the line below the minimum accrues nothing; the rest accrue');
SELECT is((SELECT total_cents FROM public.orders WHERE id = 'ord-t'), 32490::bigint,
  'a scale label is charged by its printed price');
SELECT results_eq(
  $$ SELECT item_total_cents, amount_cents FROM public.commissions WHERE order_item_id = 'label' $$,
  $$ VALUES (4990::bigint, 499::bigint) $$, 'and pays commission on it');
SELECT is((SELECT count(*)::int FROM public.commissions WHERE order_item_id = 'below'), 0,
  'below the minimum there is no commission');
SELECT results_eq(
  $$ SELECT item_total_cents, amount_cents FROM public.commissions WHERE order_item_id = 'at' $$,
  $$ VALUES (5000::bigint, 500::bigint) $$,
  'at the minimum the normal 10% applies to the line total, by the minimum snapshotted at sale'
);
SELECT is((SELECT amount_cents FROM public.commissions WHERE order_item_id = 'above'), 700::bigint,
  'above the minimum a fixed commission applies as usual');
SELECT is((SELECT amount_cents FROM public.commissions WHERE order_item_id = 'legacy'), 250::bigint,
  'a line sold without a minimum keeps its commission');
SELECT is((SELECT amount_cents FROM public.commissions WHERE order_item_id = 'svc'), 4000::bigint,
  'services are unaffected');
SELECT lives_ok($$ SELECT public.undo_close_order('org-t', 'ord-t') $$,
  'undoing the close');
SELECT is((SELECT count(*)::int FROM public.commissions WHERE order_id = 'ord-t'), 0,
  'undo removes exactly what the close accrued');

SELECT * FROM finish();
ROLLBACK;
