-- The plan scope (covered items/categories and time window) is enforced by
-- the SQL functions that consume a plan (#431), not only by the app.
BEGIN;
SELECT plan(12);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, mobile, completion_completed, created_at, updated_at) VALUES
  ('owner-p', 'o@p', 'Owner', true, NULL, false, now(), now()),
  ('pro-p', 'p@p', 'Pro', true, '5511900000001', false, now(), now()),
  ('client-p', 'c@p', 'Client', true, NULL, true, now(), now()),
  ('free-p', 'f@p', 'Free', true, NULL, true, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-p', 'org-p', 'Org P', 'org-p', 'barbershop', 'owner-p', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-p', 'org-p_owner-p', 'owner-p', 'owner', 'active', now(), '{}', now()),
  ('org-p', 'org-p_pro-p', 'pro-p', 'member_operator', 'active', now(), '{"canBeBooked":true}', now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, mobile, created_at, updated_at) VALUES
  ('org-p', 'unit-p', 'Unit P', 'unit-p', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30,"cancellationPolicy":{"enabled":true,"minNoticeMinutes":120},"businessHours":{"monday":{"open":"09:00","close":"18:00"},"tuesday":{"open":"09:00","close":"18:00"},"wednesday":null,"thursday":null,"friday":null,"saturday":null,"sunday":null}}',
   '{"kind":"informal"}', true, '5511987654321', now(), now());
INSERT INTO public.categories (org_id, id, name, active, unit_ids, created_at, updated_at) VALUES
  ('org-p', 'cat-a', 'Cortes', true, '["unit-p"]', now(), now()),
  ('org-p', 'cat-b', 'Química', true, '["unit-p"]', now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, commission, unit_id, public_visible, category_id, created_at, updated_at) VALUES
  ('org-p', 'svc-a', 'service', 'Corte', 5000, 'visible', true, 30, NULL, 'unit-p', true, 'cat-a', now(), now()),
  ('org-p', 'svc-b', 'service', 'Progressiva', 9000, 'visible', true, 30, NULL, 'unit-p', true, 'cat-b', now(), now());
INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at) VALUES
  ('org-p', 'mo-p', 'pro-p', 'org-p_pro-p', '["unit-p"]', '["svc-a","svc-b"]', now(), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-p', 'cust-p', 'client-p', now(), now());
INSERT INTO public.subscriptions (org_id, id, unit_id, customer_id, customer_user_id, status, billing_cycle,
  cancel_at_period_end, past_due_cycles, past_due_threshold, plan, current_period, next_charge_date, created_at, updated_at) VALUES
  ('org-p', 'sub-p', 'unit-p', 'cust-p', 'client-p', 'active', 'monthly', false, 0, 3,
   '{"includedItemIds":[],"includedCategoryIds":["cat-a"],"usageLimit":{"kind":"count","quantity":4},"allowedTimeScope":{"daysOfWeek":[1],"hourRange":{"start":"09:00","end":"12:00"}}}',
   '{"consumed":0}', '2030-02-01', now(), now());
INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org-p', 'ord-out', 'unit-p', 'cust-p', 'open', 0, 0, 0,
   '[{"id":"i1","kind":"service","refId":"svc-a","name":"Corte","quantity":1,"unitPriceCents":5000,"coverage":"subscription"},{"id":"i2","kind":"service","refId":"svc-b","name":"Progressiva","quantity":1,"unitPriceCents":9000,"coverage":"subscription"}]',
   now(), now()),
  ('org-p', 'ord-in', 'unit-p', 'cust-p', 'open', 0, 0, 0,
   '[{"id":"i1","kind":"service","refId":"svc-a","name":"Corte","quantity":1,"unitPriceCents":5000,"coverage":"subscription"},{"id":"i2","kind":"service","refId":"svc-b","name":"Progressiva","quantity":1,"unitPriceCents":9000,"coverage":"sale"}]',
   now(), now());

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('client-p');

SELECT throws_ok($$ SELECT * FROM public.self_book_appointment('org-p', 'unit-p', 'svc-b', 'mo-p', 'appt-cat', '2030-01-07 13:00+00') $$,
  'P0001', 'plan_category_out_of_scope', 'self-booking a service outside the plan categories is refused');
SELECT throws_ok($$ SELECT * FROM public.self_book_appointment('org-p', 'unit-p', 'svc-a', 'mo-p', 'appt-hour', '2030-01-07 16:00+00') $$,
  'P0001', 'plan_time_out_of_scope', 'self-booking after the plan hour range (in the unit timezone) is refused');
SELECT throws_ok($$ SELECT * FROM public.self_book_appointment('org-p', 'unit-p', 'svc-a', 'mo-p', 'appt-end', '2030-01-07 15:00+00') $$,
  'P0001', 'plan_time_out_of_scope', 'the plan hour range end is exclusive');
SELECT throws_ok($$ SELECT * FROM public.self_book_appointment('org-p', 'unit-p', 'svc-a', 'mo-p', 'appt-day', '2030-01-08 13:00+00') $$,
  'P0001', 'plan_time_out_of_scope', 'self-booking on a weekday outside the plan is refused');
SELECT results_eq($$ SELECT customer_created FROM public.self_book_appointment('org-p', 'unit-p', 'svc-a', 'mo-p', 'appt-ok', '2030-01-07 12:00+00') $$,
  $$ VALUES (false) $$, 'self-booking inside the plan scope works');

SELECT pg_temp.as_user('free-p');
SELECT results_eq($$ SELECT customer_created FROM public.self_book_appointment('org-p', 'unit-p', 'svc-b', 'mo-p', 'appt-free', '2030-01-08 19:00+00') $$,
  $$ VALUES (true) $$, 'a customer without a plan is not bound by any plan scope');

SELECT pg_temp.as_user('owner-p');
SELECT throws_ok($$ SELECT public.close_order('org-p', 'ord-out', false, '{}', NULL, 'sub-p') $$,
  'P0001', 'subscription_item_not_covered', 'closing with a covered item outside the plan is refused');
SELECT lives_ok($$ SELECT public.close_order('org-p', 'ord-in', false, '{}', 'pix', 'sub-p') $$,
  'closing with only plan items covered works');
RESET ROLE;

SELECT is((SELECT status FROM public.orders WHERE id = 'ord-out'), 'open', 'the refused order stays open');
SELECT is((SELECT (current_period ->> 'consumed')::numeric FROM public.subscriptions WHERE id = 'sub-p'), 1::numeric,
  'only the in-scope close consumes the plan');

UPDATE public.subscriptions SET plan = '{}' WHERE id = 'sub-p';
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-p');
SELECT lives_ok($$ SELECT public.undo_close_order('org-p', 'ord-in') $$,
  'undoing a close does not re-check the plan scope');
RESET ROLE;
SELECT is((SELECT (current_period ->> 'consumed')::numeric FROM public.subscriptions WHERE id = 'sub-p'), 0::numeric,
  'the undo gives the usage back');

SELECT * FROM finish();
ROLLBACK;
