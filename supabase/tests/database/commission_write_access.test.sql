-- Who writes commissions (20270211100000_commission_write_access.sql).
BEGIN;
SELECT plan(11);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-w', 'o@w', 'Owner', true, false, now(), now()),
  ('pro-w', 'p@w', 'Pro', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-w', 'org-w', 'Org W', 'org-w', 'barbershop', 'owner-w', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-w', 'org-w_owner-w', 'owner-w', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org-w', 'org-w_pro-w', 'pro-w', 'member_operator', 'active', now(), private.default_permissions('member_operator'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-w', 'unit-w', 'Unit W', 'unit-w', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());
INSERT INTO public.orders (org_id, id, unit_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org-w', 'closed-w', 'unit-w', 'closed', now(), 'cash', 0, 5000, 5000, '[{"id":"i1","kind":"service","refId":"s","name":"Corte","quantity":1,"unitPriceCents":5000}]', now(), now()),
  ('org-w', 'open-w', 'unit-w', 'open', NULL, NULL, 0, 0, 0, '[]', now(), now()),
  ('org-w', 'gone-w', 'unit-w', 'cancelled', NULL, NULL, 0, 0, 0, '[]', now(), now());
INSERT INTO public.cash_movements (org_id, id, unit_id, kind, direction, amount_cents, payment_method, order_id, recorded_by_uid, created_at) VALUES
  ('org-w', 'cash-w', 'unit-w', 'sale', 'in', 5000, 'cash', 'closed-w', 'owner-w', now());

INSERT INTO public.commissions (org_id, id, order_id, order_item_id, attributed_user_id, attributed_member_name, item_kind, item_name, item_total_cents, commission_kind, commission_value, amount_cents, liquidation_status, created_at) VALUES
  ('org-w', 'com-w', 'closed-w', 'i1', 'pro-w', 'Pro', 'service', 'Corte', 5000, 'percentage', 50, 2500, 'pendente', now());

SELECT ok(has_table_privilege('authenticated', 'public.commissions', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.commissions', 'INSERT, UPDATE, DELETE, TRUNCATE'),
  'members only read whole commissions');
SELECT ok(NOT has_any_column_privilege('anon', 'public.commissions', 'INSERT, UPDATE'),
  'a visitor writes none');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('pro-w');
SELECT is_empty($$ UPDATE public.commissions SET liquidation_status = 'pago', paid_at = now() WHERE id = 'com-w' RETURNING id $$,
  'a member without the finances does not settle a commission');

SELECT pg_temp.as_user('owner-w');
SELECT throws_ok($$ INSERT INTO public.commissions (org_id, id, order_id, order_item_id, attributed_user_id, attributed_member_name, item_kind, item_name, item_total_cents, commission_kind, commission_value, amount_cents, liquidation_status, created_at)
  VALUES ('org-w', 'fake', 'closed-w', 'i2', 'pro-w', 'Pro', 'service', 'Corte', 5000, 'percentage', 50, 2500, 'pendente', now()) $$,
  '42501', NULL, 'not even the owner creates a commission by hand');
SELECT throws_ok($$ UPDATE public.commissions SET amount_cents = 1 WHERE id = 'com-w' $$,
  '42501', NULL, 'nor changes its amount');
SELECT throws_ok($$ UPDATE public.commissions SET attributed_user_id = 'owner-w' WHERE id = 'com-w' $$,
  '42501', NULL, 'nor who it belongs to');
SELECT throws_ok($$ DELETE FROM public.commissions WHERE id = 'com-w' $$,
  '42501', NULL, 'nor deletes it');
SELECT throws_ok($$ UPDATE public.commissions SET payment_proof = 'x' WHERE id = 'com-w' $$,
  '42501', NULL, 'nor writes a proof without settling it');
SELECT isnt_empty($$ UPDATE public.commissions SET liquidation_status = 'pago', paid_at = now(), payment_proof = 'pix' WHERE id = 'com-w' RETURNING id $$,
  'who manages the finances settles a pending commission');
SELECT is_empty($$ UPDATE public.commissions SET liquidation_status = 'pendente', paid_at = NULL, payment_proof = NULL WHERE id = 'com-w' RETURNING id $$,
  'a settled commission does not reopen');
SELECT is_empty($$ UPDATE public.commissions SET payment_proof = 'other' WHERE id = 'com-w' RETURNING id $$,
  'nor changes');

SELECT * FROM finish();
ROLLBACK;
