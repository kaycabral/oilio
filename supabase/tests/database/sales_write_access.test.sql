-- Who writes sales and the cash book (20270209100000_sales_write_access.sql).
BEGIN;
SELECT plan(19);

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

SELECT ok(has_table_privilege('authenticated', 'public.cash_movements', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.cash_movements', 'INSERT, UPDATE, DELETE, TRUNCATE'),
  'members only read the cash book');
SELECT ok(NOT has_table_privilege('authenticated', 'public.orders', 'DELETE, TRUNCATE'),
  'no member deletes a sale');
SELECT ok(NOT has_table_privilege('anon', 'public.orders', 'INSERT, UPDATE, DELETE')
  AND NOT has_table_privilege('anon', 'public.cash_movements', 'INSERT, UPDATE, DELETE'),
  'a visitor writes neither');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('pro-w');

SELECT throws_ok($$ INSERT INTO public.cash_movements (org_id, id, unit_id, kind, direction, amount_cents, recorded_by_uid, created_at)
  VALUES ('org-w', 'fake', 'unit-w', 'sangria', 'out', 5000, 'pro-w', now()) $$,
  '42501', NULL, 'a member cannot record a cash movement');
SELECT throws_ok($$ UPDATE public.cash_movements SET amount_cents = 1 WHERE id = 'cash-w' $$,
  '42501', NULL, 'nor change one');
SELECT throws_ok($$ DELETE FROM public.orders WHERE id = 'closed-w' $$,
  '42501', NULL, 'nor delete a sale');
SELECT throws_ok($$ INSERT INTO public.orders (org_id, id, unit_id, status, closed_at, payment_method, discount_cents, subtotal_cents, total_cents, items, created_at)
  VALUES ('org-w', 'fake', 'unit-w', 'closed', now(), 'cash', 0, 5000, 5000, '[{"id":"i1","kind":"service","refId":"s","name":"Corte","quantity":1,"unitPriceCents":5000}]', now()) $$,
  '42501', NULL, 'nor insert a sale already closed');
SELECT throws_ok($$ UPDATE public.orders SET payments = '[]' WHERE id = 'open-w' $$,
  '42501', NULL, 'nor write the payments of an open sale');

SELECT is_empty($$ UPDATE public.orders SET total_cents = 1 WHERE id = 'closed-w' RETURNING id $$,
  'a closed sale does not change');
SELECT is_empty($$ UPDATE public.orders SET status = 'cancelled' WHERE id = 'closed-w' RETURNING id $$,
  'nor is it cancelled directly');
SELECT is_empty($$ UPDATE public.orders SET status = 'open' WHERE id = 'gone-w' RETURNING id $$,
  'a cancelled sale does not reopen');

SELECT pg_temp.as_user('owner-w');
SELECT is_empty($$ UPDATE public.orders SET total_cents = 1 WHERE id = 'closed-w' RETURNING id $$,
  'not even for the owner');
SELECT throws_ok($$ DELETE FROM public.cash_movements WHERE id = 'cash-w' $$,
  '42501', NULL, 'who does not erase the cash book either');

SELECT pg_temp.as_user('pro-w');
SELECT lives_ok($$ INSERT INTO public.orders (org_id, id, unit_id, customer_id, appointment_id, status, closed_at, payment_method, discount_cents, discount_percent, subtotal_cents, total_cents, items, created_at)
  VALUES ('org-w', 'new-w', 'unit-w', NULL, NULL, 'open', NULL, NULL, 0, NULL, 0, 0, '[]', now()) $$,
  'a member opens a sale');
SELECT isnt_empty($$ UPDATE public.orders SET items = '[{"id":"i1","kind":"service","refId":"s","name":"Corte","quantity":1,"unitPriceCents":100}]', discount_cents = 10, subtotal_cents = 100, total_cents = 90, client_ref = 'ref-12345678' WHERE id = 'new-w' RETURNING id $$,
  'edits it while open');
SELECT throws_ok($$ UPDATE public.orders SET status = 'closed', closed_at = now() WHERE id = 'new-w' $$,
  '42501', NULL, 'cannot close it without the closing function');
SELECT isnt_empty($$ UPDATE public.orders SET status = 'cancelled' WHERE id = 'new-w' RETURNING id $$,
  'and cancels it');
RESET ROLE;

SELECT is((SELECT total_cents FROM public.orders WHERE id = 'closed-w'), 5000::bigint,
  'the closed sale is intact');
SELECT is((SELECT count(*)::int || ':' || sum(amount_cents) FROM public.cash_movements WHERE org_id = 'org-w'), '1:5000',
  'and so is the cash book');

SELECT * FROM finish();
ROLLBACK;
