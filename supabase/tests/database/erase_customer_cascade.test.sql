-- LGPD erasure cascade in SQL (#559): erase_customer_cascade cancels the
-- subject's subscriptions, pending charges and future appointments under the
-- caller's RLS; cancel_own_future_appointments is the subject's own path.
BEGIN;
SELECT plan(14);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-e', 'o@e', 'Owner', true, false, now(), now()),
  ('pro-e', 'p@e', 'Pro', true, false, now(), now()),
  ('client-e', 'c@e', 'Client', true, true, now(), now()),
  ('other-e', 'x@e', 'Other', true, true, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-e', 'org-e', 'Org E', 'org-e', 'barbershop', 'owner-e', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-e', 'org-e_owner-e', 'owner-e', 'owner', 'active', now(), '{}', now()),
  ('org-e', 'org-e_pro-e', 'pro-e', 'member_operator', 'active', now(), '{"canBeBooked":true}', now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-e', 'unit-e', 'Unit E', 'unit-e', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', true, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, commission, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-e', 'svc-e', 'service', 'Corte', 5000, 'visible', true, 30, NULL, 'unit-e', true, now(), now());
INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at) VALUES
  ('org-e', 'mo-e', 'pro-e', 'org-e_pro-e', '["unit-e"]', '["svc-e"]', now(), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-e', 'cust-e', 'client-e', now(), now()),
  ('org-e', 'cust-x', 'other-e', now(), now());
INSERT INTO public.subscriptions (org_id, id, unit_id, customer_id, customer_user_id, status, billing_cycle,
  cancel_at_period_end, past_due_cycles, past_due_threshold, plan, current_period, next_charge_date, created_at, updated_at) VALUES
  ('org-e', 'sub-e', 'unit-e', 'cust-e', 'client-e', 'active', 'monthly', false, 0, 3, '{}', '{}', '2030-02-01', now(), now()),
  ('org-e', 'sub-x', 'unit-e', 'cust-x', 'other-e', 'active', 'monthly', false, 0, 3, '{}', '{}', '2030-02-01', now(), now());
INSERT INTO public.charges (org_id, id, unit_id, subscription_id, customer_id, amount_cents, period_start_at,
  period_end_at, due_date, status, attempts, created_at, updated_at) VALUES
  ('org-e', 'chg-pending', 'unit-e', 'sub-e', 'cust-e', 9000, '2030-01-01', '2030-02-01', '2030-01-01', 'scheduled', 0, now(), now()),
  ('org-e', 'chg-failed', 'unit-e', 'sub-e', 'cust-e', 9000, '2029-12-01', '2030-01-01', '2029-12-01', 'failed', 1, now(), now()),
  ('org-e', 'chg-x', 'unit-e', 'sub-x', 'cust-x', 9000, '2030-01-01', '2030-02-01', '2030-01-01', 'scheduled', 0, now(), now());
INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id, customer_user_id,
  member_operator_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot,
  cancellation_policy_snapshot, tracking, created_at, updated_at)
SELECT 'org-e', 'appt-' || g, 'unit-e', 'org-e_pro-e', 'mo-e', 'cust-e', 'svc-e', 'client-e', 'pro-e',
  now() + make_interval(hours => g), now() + make_interval(hours => g, mins => 30), 'scheduled', 5000, 30, NULL, '{}', now(), now()
FROM generate_series(1, 1200) g;
INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id, customer_user_id,
  member_operator_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot,
  cancellation_policy_snapshot, tracking, created_at, updated_at) VALUES
  ('org-e', 'appt-past', 'unit-e', 'org-e_pro-e', 'mo-e', 'cust-e', 'svc-e', 'client-e', 'pro-e',
   now() - interval '2 hours', now() - interval '90 minutes', 'scheduled', 5000, 30, NULL, '{}', now(), now()),
  ('org-e', 'appt-x', 'unit-e', 'org-e_pro-e', 'mo-e', 'cust-x', 'svc-e', 'other-e', 'pro-e',
   now() + interval '1300 hours', now() + interval '1300 hours 30 minutes', 'scheduled', 5000, 30, NULL, '{}', now(), now());

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('pro-e');
SELECT results_eq($$ SELECT * FROM public.erase_customer_cascade('org-e', 'client-e', 'pro-e') $$,
  $$ VALUES (false, 0, 0, 1200) $$,
  'without canManageSubscriptions only the future appointments are cancelled, past the 1000-row cap');

SELECT pg_temp.as_user('owner-e');
SELECT results_eq($$ SELECT * FROM public.erase_customer_cascade('org-e', 'client-e', 'owner-e') $$,
  $$ VALUES (true, 1, 1, 0) $$,
  'the owner cancels the subject''s active subscription and its pending charge');
SELECT results_eq($$ SELECT * FROM public.erase_customer_cascade('org-e', 'client-e') $$,
  $$ VALUES (false, 0, 0, 0) $$, 'erasing again finds nothing running');

SELECT set_config('request.jwt.claims', '', true);
SELECT throws_ok($$ SELECT public.erase_customer_cascade('org-e', 'client-e') $$,
  '42501', NULL, 'a call without a session is refused');
SELECT pg_temp.as_user('other-e');
SELECT is(public.cancel_own_future_appointments('org-e'), 1, 'a customer cancels their own future appointments');
SELECT is(public.cancel_own_future_appointments('org-e'), 0, 'cancelling again finds nothing');
RESET ROLE;

SELECT results_eq($$ SELECT status, cancelled_at IS NOT NULL, next_charge_date FROM public.subscriptions WHERE id = 'sub-e' $$,
  $$ VALUES ('cancelled'::text, true, NULL::timestamptz) $$, 'the subscription is cancelled');
SELECT results_eq($$ SELECT id, status, last_actor_uid FROM public.charges WHERE org_id = 'org-e' ORDER BY id $$,
  $$ VALUES ('chg-failed'::text, 'failed'::text, NULL::text), ('chg-pending', 'cancelled', 'owner-e'), ('chg-x', 'scheduled', NULL) $$,
  'only the pending charge of the subject is cancelled, stamped with the actor');
SELECT is((SELECT status FROM public.subscriptions WHERE id = 'sub-x'), 'active', 'another customer''s subscription is untouched');
SELECT is((SELECT count(*)::int FROM public.appointments WHERE customer_user_id = 'client-e' AND status = 'cancelled'
  AND tracking ->> 'cancelledBy' = 'system' AND (tracking ->> 'cancelledNoticeMinutes')::int >= 0), 1200,
  'every future appointment is cancelled by the system with its notice');
SELECT is((SELECT status FROM public.appointments WHERE id = 'appt-past'), 'scheduled', 'a past appointment is untouched');
SELECT is((SELECT status FROM public.appointments WHERE id = 'appt-x'), 'cancelled', 'the self path cancels the caller''s appointment');

SELECT is((SELECT count(*)::int FROM public.customer_ids_in_unit('org-e', 'unit-e')), 2, 'customer_ids_in_unit still lists the unit''s customers');
SELECT results_eq($$ SELECT * FROM public.customer_ids_in_unit('org-e', 'unit-e') $$,
  $$ VALUES ('cust-e'::text), ('cust-x') $$, 'customer_ids_in_unit has a stable order for paging');

SELECT * FROM finish();
ROLLBACK;
