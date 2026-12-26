-- Customer writes respect the unit's grid, agenda blocks and notice window in
-- the database (#429), and customers cancel their own subscriptions only
-- through end_own_subscriptions.
BEGIN;
SELECT plan(24);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, mobile, completion_completed, created_at, updated_at) VALUES
  ('owner-s', 'o@s', 'Owner', true, NULL, false, now(), now()),
  ('pro-s', 'p@s', 'Pro', true, '5511900000001', false, now(), now()),
  ('pro-t', 't@s', 'Pro T', true, '5511900000002', false, now(), now()),
  ('client-s', 'c@s', 'Client', true, NULL, true, now(), now()),
  ('other-s', 'x@s', 'Other', true, NULL, true, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-s', 'org-s', 'Org S', 'org-s', 'barbershop', 'owner-s', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-s', 'org-s_owner-s', 'owner-s', 'owner', 'active', now(), '{}', now()),
  ('org-s', 'org-s_pro-s', 'pro-s', 'member_operator', 'active', now(), '{"canBeBooked":true}', now()),
  ('org-s', 'org-s_pro-t', 'pro-t', 'member_operator', 'active', now(), '{"canBeBooked":true}', now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, mobile, created_at, updated_at) VALUES
  ('org-s', 'unit-s', 'Unit S', 'unit-s', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30,"cancellationPolicy":{"enabled":true,"minNoticeMinutes":120},"businessHours":{"monday":[{"open":"09:00","close":"12:00"},{"open":"13:00","close":"18:00"}],"tuesday":{"open":"09:00","close":"18:00"},"wednesday":{"open":"09:00","close":"18:00"},"thursday":null,"friday":null,"saturday":null,"sunday":null}}',
   '{"kind":"informal"}', true, '5511987654321', now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, commission, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-s', 'svc-s', 'service', 'Corte', 5000, 'visible', true, 30, NULL, 'unit-s', true, now(), now());
INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at) VALUES
  ('org-s', 'mo-s', 'pro-s', 'org-s_pro-s', '["unit-s"]', '["svc-s"]', now(), now()),
  ('org-s', 'mo-t', 'pro-t', 'org-s_pro-t', '["unit-s"]', '["svc-s"]', now(), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-s', 'cust-s', 'client-s', now(), now()),
  ('org-s', 'cust-x', 'other-s', now(), now());
INSERT INTO public.agenda_blocks (org_id, id, unit_id, kind, member_operation_id, block, created_at, updated_at) VALUES
  ('org-s', 'blk-rec', 'unit-s', 'recurring', NULL,
   '{"reason":"Reunião","weekday":"tuesday","open":"15:00","close":"16:00","startAt":null,"endAt":null}', now(), now()),
  ('org-s', 'blk-one', 'unit-s', 'one_off', 'mo-s',
   '{"reason":"Folga","weekday":null,"open":null,"close":null,"startAt":"2030-01-09T12:00:00.000Z","endAt":"2030-01-09T15:00:00.000Z"}', now(), now()),
  ('org-s', 'blk-other', 'unit-s', 'one_off', 'mo-t',
   '{"reason":"Folga","weekday":null,"open":null,"close":null,"startAt":"2030-01-08T12:00:00.000Z","endAt":"2030-01-08T14:00:00.000Z"}', now(), now());
INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id, customer_user_id,
  member_operator_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot,
  cancellation_policy_snapshot, tracking, created_at, updated_at)
VALUES
  ('org-s', 'appt-r', 'unit-s', 'org-s_pro-s', 'mo-s', 'cust-s', 'svc-s', 'client-s', 'pro-s',
   '2030-01-07 13:00+00', '2030-01-07 13:30+00', 'scheduled', 5000, 30, '{"enabled":true,"minNoticeMinutes":120}', '{}', now(), now()),
  ('org-s', 'appt-soon', 'unit-s', 'org-s_pro-s', 'mo-s', 'cust-s', 'svc-s', 'client-s', 'pro-s',
   now() + interval '30 minutes', now() + interval '60 minutes', 'scheduled', 5000, 30, '{"enabled":true,"minNoticeMinutes":120}', '{}', now(), now());
INSERT INTO public.subscriptions (org_id, id, unit_id, customer_id, customer_user_id, status, billing_cycle,
  cancel_at_period_end, past_due_cycles, past_due_threshold, plan, current_period, next_charge_date, created_at, updated_at) VALUES
  ('org-s', 'sub-s', 'unit-s', 'cust-s', 'client-s', 'active', 'monthly', false, 0, 3, '{}', '{}', '2030-02-01', now(), now()),
  ('org-s', 'sub-x', 'unit-s', 'cust-x', 'other-s', 'active', 'monthly', false, 0, 3, '{}', '{}', '2030-02-01', now(), now());
INSERT INTO public.charges (org_id, id, unit_id, subscription_id, customer_id, amount_cents, period_start_at,
  period_end_at, due_date, status, attempts, created_at, updated_at) VALUES
  ('org-s', 'chg-pending', 'unit-s', 'sub-s', 'cust-s', 9000, '2030-01-01', '2030-02-01', '2030-01-01', 'scheduled', 0, now(), now()),
  ('org-s', 'chg-failed', 'unit-s', 'sub-s', 'cust-s', 9000, '2029-12-01', '2030-01-01', '2029-12-01', 'failed', 1, now(), now()),
  ('org-s', 'chg-x', 'unit-s', 'sub-x', 'cust-x', 9000, '2030-01-01', '2030-02-01', '2030-01-01', 'scheduled', 0, now(), now());

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('client-s');

SELECT throws_ok($$ SELECT public.reschedule_own_appointment('org-s', 'appt-r', '2030-01-07 22:00+00') $$,
  '22023', 'slot_unavailable', 'rescheduling after closing is refused');
SELECT throws_ok($$ SELECT public.reschedule_own_appointment('org-s', 'appt-r', '2030-01-07 15:00+00') $$,
  '22023', 'slot_unavailable', 'rescheduling into the gap between ranges is refused');
SELECT throws_ok($$ SELECT public.reschedule_own_appointment('org-s', 'appt-r', '2030-01-07 14:45+00') $$,
  '22023', 'slot_unavailable', 'rescheduling off the slot step is refused');
SELECT throws_ok($$ SELECT public.reschedule_own_appointment('org-s', 'appt-r', '2030-01-07 20:45+00') $$,
  '22023', 'slot_unavailable', 'rescheduling past closing time is refused');
SELECT throws_ok($$ SELECT public.reschedule_own_appointment('org-s', 'appt-r', '2030-01-07 13:00:30+00') $$,
  '22023', 'slot_unavailable', 'rescheduling to a start with seconds is refused');
SELECT throws_ok($$ SELECT public.reschedule_own_appointment('org-s', 'appt-r', '2030-01-10 13:00+00') $$,
  '22023', 'slot_unavailable', 'rescheduling to a closed weekday is refused');
SELECT throws_ok($$ SELECT public.reschedule_own_appointment('org-s', 'appt-r', '2030-01-08 18:30+00') $$,
  '22023', 'slot_unavailable', 'rescheduling into a recurring block is refused');
SELECT throws_ok($$ SELECT public.reschedule_own_appointment('org-s', 'appt-r', '2030-01-09 14:30+00') $$,
  '22023', 'slot_unavailable', 'rescheduling into the professional''s one-off block is refused');
SELECT throws_ok($$ SELECT public.reschedule_own_appointment('org-s', 'appt-soon', '2030-01-08 13:00+00') $$,
  '22023', 'outside_notice_window', 'rescheduling inside the notice window is refused');
SELECT is(public.reschedule_own_appointment('org-s', 'appt-r', '2030-01-08 12:00+00'), true,
  'a block of another professional does not stop the reschedule');
SELECT is(public.reschedule_own_appointment('org-s', 'appt-r', '2030-01-07 16:00+00'), true,
  'a start in the second range of the day is accepted');
SELECT is(public.reschedule_own_appointment('org-s', 'appt-r', '2030-01-07 20:30+00'), true,
  'a slot that ends at closing time is accepted');

SELECT throws_ok($$ SELECT * FROM public.self_book_appointment('org-s', 'unit-s', 'svc-s', 'mo-s', 'appt-off', '2030-01-07 22:00+00') $$,
  '22023', 'slot_unavailable', 'self-booking after closing is refused');
SELECT throws_ok($$ SELECT * FROM public.self_book_appointment('org-s', 'unit-s', 'svc-s', 'mo-t', 'appt-blk', '2030-01-08 18:00+00') $$,
  '22023', 'slot_unavailable', 'self-booking into a block is refused');
SELECT throws_ok($$ SELECT * FROM public.self_book_appointment('org-s', 'unit-s', 'svc-s', 'mo-t', 'appt-past', '2020-01-07 13:00+00') $$,
  '22023', 'slot_unavailable', 'self-booking in the past is refused');
SELECT results_eq($$ SELECT customer_created FROM public.self_book_appointment('org-s', 'unit-s', 'svc-s', 'mo-t', 'appt-ok', '2030-01-08 17:30+00') $$,
  $$ VALUES (false) $$, 'self-booking an open slot still works');

SELECT is_empty($$ UPDATE public.subscriptions SET plan = '{"priceCents":1}' WHERE id = 'sub-s' RETURNING id $$,
  'a customer cannot change their subscription directly');
SELECT is_empty($$ UPDATE public.subscriptions SET status = 'cancelled' WHERE id = 'sub-s' RETURNING id $$,
  'a customer cannot even cancel their subscription directly');
SELECT is_empty($$ UPDATE public.charges SET status = 'cancelled' WHERE id = 'chg-pending' RETURNING id $$,
  'a customer cannot change a charge directly');
SELECT results_eq($$ SELECT * FROM public.end_own_subscriptions('org-s') $$,
  $$ VALUES (true, 1, 1) $$, 'a customer cancels their own active subscriptions and pending charges');
SELECT results_eq($$ SELECT * FROM public.end_own_subscriptions('org-s') $$,
  $$ VALUES (false, 0, 0) $$, 'cancelling again finds nothing active');
RESET ROLE;

SELECT results_eq($$ SELECT status, cancel_at_period_end, next_charge_date, cancelled_at IS NOT NULL, plan
  FROM public.subscriptions WHERE id = 'sub-s' $$,
  $$ VALUES ('cancelled'::text, false, NULL::timestamptz, true, '{}'::jsonb) $$,
  'cancelling touches only the cancellation columns');
SELECT results_eq($$ SELECT id, status FROM public.charges WHERE org_id = 'org-s' ORDER BY id $$,
  $$ VALUES ('chg-failed'::text, 'failed'::text), ('chg-pending', 'cancelled'), ('chg-x', 'scheduled') $$,
  'only the pending charges of the own subscription are cancelled');
SELECT is((SELECT status FROM public.subscriptions WHERE id = 'sub-x'), 'active',
  'another customer''s subscription is untouched');

SELECT * FROM finish();
ROLLBACK;
