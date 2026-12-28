-- Commission per professional within a service (20261231950000_member_service_commission.sql):
-- the professional's rule wins over the service's at close, only for that
-- professional and that service; without a rule the close is unchanged, and
-- closed sales keep their commissions when a rule changes later.
BEGIN;
SELECT plan(20);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-m', 'o@t', 'Owner', true, false, now(), now()),
  ('lead-m', 'l@t', 'Lead', true, false, now(), now()),
  ('pro-m', 'p@t', 'Pro', true, false, now(), now()),
  ('owner-x', 'x@t', 'Other', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-m', 'org-m', 'Org M', 'org-m', 'barbershop', 'owner-m', '{}', now(), now()),
  ('org-x', 'org-x', 'Org X', 'org-x', 'barbershop', 'owner-x', '{}', now(), now());
UPDATE public.org_roles SET permissions = permissions || '{"canCharge": true}'::jsonb
WHERE org_id = 'org-m' AND id = 'member_operator';
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-m', 'org-m_owner-m', 'owner-m', 'owner', 'active', now(), '{}', now()),
  ('org-m', 'org-m_lead-m', 'lead-m', 'member_operator', 'active', now(), '{}', now()),
  ('org-m', 'org-m_pro-m', 'pro-m', 'member_operator', 'active', now(), '{}', now()),
  ('org-x', 'org-x_owner-x', 'owner-x', 'owner', 'active', now(), '{}', now());
INSERT INTO public.org_billing (org_id, id, tier, status, created_at, updated_at) VALUES
  ('org-m', 'org-m', 'pro', 'active', now(), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org-m', 'unit-m', 'Centro', 'centro-m', 'America/Sao_Paulo', 'fixed', 'informal', '{}', '{}', '{}', now(), now()),
  ('org-x', 'unit-x', 'Outra', 'outra-x', 'America/Sao_Paulo', 'fixed', 'informal', '{}', '{}', '{}', now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, commission, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-m', 'svc-cut', 'service', 'Corte', 10000, 'visible', true, 30, '{"kind":"percentage","value":40}', 'unit-m', false, now(), now()),
  ('org-m', 'svc-beard', 'service', 'Barba', 5000, 'visible', true, 30, NULL, 'unit-m', false, now(), now()),
  ('org-x', 'svc-x', 'service', 'Corte X', 5000, 'visible', true, 30, NULL, 'unit-x', false, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_stock, commission, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-m', 'prod-m', 'product', 'Pomada', 3000, 'visible', true, '{"unit-m":10}', '{"kind":"percentage","value":10}', 'unit-m', false, now(), now());
INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at) VALUES
  ('org-m', 'mo-lead', 'lead-m', 'org-m_lead-m', '["unit-m"]', '["svc-cut","svc-beard"]', now(), now()),
  ('org-m', 'mo-pro', 'pro-m', 'org-m_pro-m', '["unit-m"]', '["svc-cut"]', now(), now());

INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org-m', 'ord-before', 'unit-m', NULL, 'open', 0, 10000, 10000, '[
    {"id":"b1","kind":"service","refId":"svc-cut","name":"Corte","quantity":1,"unitPriceCents":10000,
     "commission":{"kind":"percentage","value":40},"attributedUserId":"lead-m","coverage":"sale"}
  ]', now(), now()),
  ('org-m', 'ord-after', 'unit-m', NULL, 'open', 0, 28000, 28000, '[
    {"id":"a1","kind":"service","refId":"svc-cut","name":"Corte","quantity":1,"unitPriceCents":10000,
     "commission":{"kind":"percentage","value":40},"attributedUserId":"lead-m","coverage":"sale"},
    {"id":"a2","kind":"service","refId":"svc-cut","name":"Corte","quantity":1,"unitPriceCents":10000,
     "commission":{"kind":"percentage","value":40},"attributedUserId":"pro-m","coverage":"sale"},
    {"id":"a3","kind":"service","refId":"svc-beard","name":"Barba","quantity":1,"unitPriceCents":5000,
     "commission":null,"attributedUserId":"lead-m","coverage":"sale"},
    {"id":"a4","kind":"product","refId":"svc-cut","name":"Pomada","quantity":1,"unitPriceCents":3000,
     "commission":{"kind":"percentage","value":10},"attributedUserId":"lead-m","coverage":"sale"}
  ]', now(), now());

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.member_service_commissions', 'INSERT'),
  'rules are written only through set_member_service_commissions'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.set_member_service_commissions(text, text, jsonb)', 'EXECUTE'),
  'anon cannot set rules'
);
SELECT throws_ok(
  $$ INSERT INTO public.member_service_commissions (org_id, member_operation_id, service_id, commission)
     VALUES ('org-m', 'mo-lead', 'svc-cut', '{"kind":"percentage","value":120}') $$,
  '23514', NULL, 'a percentage above 100 is refused by the database'
);

SET LOCAL ROLE authenticated;

SELECT pg_temp.as_user('owner-m');
SELECT is(public.close_order('org-m', 'ord-before', true, '{}', 'pix'), 1,
  'without a rule the close accrues the service commission');
SELECT is((SELECT amount_cents FROM public.commissions WHERE order_item_id = 'b1'), 4000::bigint,
  'and it is the service 40%, as before');

SELECT pg_temp.as_user('pro-m');
SELECT throws_ok(
  $$ SELECT public.set_member_service_commissions('org-m', 'mo-pro', '[{"serviceId":"svc-cut","commission":{"kind":"percentage","value":90}}]') $$,
  '42501', 'not_allowed', 'a professional cannot set their own commission'
);

SELECT pg_temp.as_user('owner-x');
SELECT throws_ok(
  $$ SELECT public.set_member_service_commissions('org-m', 'mo-lead', '[]') $$,
  '42501', 'not_allowed', 'another org cannot set rules'
);

SELECT pg_temp.as_user('owner-m');
SELECT throws_ok(
  $$ SELECT public.set_member_service_commissions('org-m', 'mo-lead', '[{"serviceId":"svc-x","commission":{"kind":"percentage","value":50}}]') $$,
  'P0002', 'service_not_found', 'a service of another org is refused'
);
SELECT throws_ok(
  $$ SELECT public.set_member_service_commissions('org-m', 'mo-lead', '[{"serviceId":"prod-m","commission":{"kind":"percentage","value":50}}]') $$,
  'P0002', 'service_not_found', 'a product is not a service'
);
SELECT throws_ok(
  $$ SELECT public.set_member_service_commissions('org-m', 'mo-lead', '[{"serviceId":"svc-cut","commission":{"kind":"percentage","value":50.5}}]') $$,
  '23514', NULL, 'a fractional rule is refused'
);
SELECT lives_ok(
  $$ SELECT public.set_member_service_commissions('org-m', 'mo-lead', '[
       {"serviceId":"svc-cut","commission":{"kind":"percentage","value":50}},
       {"serviceId":"svc-beard","commission":{"kind":"fixed","value":1500}}]') $$,
  'the owner sets the lead rules'
);
SELECT is((SELECT count(*)::int FROM public.member_service_commissions WHERE org_id = 'org-m'), 2,
  'the owner reads them');

SELECT is((SELECT amount_cents FROM public.commissions WHERE order_item_id = 'b1'), 4000::bigint,
  'a closed sale keeps its commission when a rule is set later');

SELECT is(public.close_order('org-m', 'ord-after', true, '{}', 'pix'), 4,
  'every item with a rule accrues');
SELECT results_eq(
  $$ SELECT commission_kind, commission_value, amount_cents FROM public.commissions WHERE order_item_id = 'a1' $$,
  $$ VALUES ('percentage'::text, 50::bigint, 5000::bigint) $$,
  'the lead gets the own 50% on the cut'
);
SELECT is((SELECT amount_cents FROM public.commissions WHERE order_item_id = 'a2'), 4000::bigint,
  'another professional on the same service keeps the service 40%');
SELECT results_eq(
  $$ SELECT commission_kind, amount_cents FROM public.commissions WHERE order_item_id = 'a3' $$,
  $$ VALUES ('fixed'::text, 1500::bigint) $$,
  'a rule applies even when the service has no commission'
);
SELECT is((SELECT amount_cents FROM public.commissions WHERE order_item_id = 'a4'), 300::bigint,
  'a product line ignores service rules');

SELECT pg_temp.as_user('owner-x');
SELECT is((SELECT count(*)::int FROM public.member_service_commissions WHERE org_id = 'org-m'), 0,
  'another org reads no rules');
SELECT pg_temp.as_user('owner-m');
SELECT lives_ok($$ SELECT public.set_member_service_commissions('org-m', 'mo-lead', '[]') $$,
  'clearing the rules');

SELECT * FROM finish();
ROLLBACK;
