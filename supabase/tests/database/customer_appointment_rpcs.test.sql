-- Customers change their own appointment only through cancel_own_appointment
-- and reschedule_own_appointment (#426): a direct UPDATE touches no row.
BEGIN;
SELECT plan(14);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-k', 'o@k', 'Owner', true, false, now(), now()),
  ('pro-k', 'p@k', 'Pro', true, false, now(), now()),
  ('client-k', 'c@k', 'Client', true, false, now(), now()),
  ('other-k', 'x@k', 'Other', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-k', 'org-k', 'Org K', 'org-k', 'barbershop', 'owner-k', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-k', 'org-k_owner-k', 'owner-k', 'owner', 'active', now(), '{}', now()),
  ('org-k', 'org-k_pro-k', 'pro-k', 'member_operator', 'active', now(), '{}', now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-k', 'unit-k', 'Unit K', 'unit-k', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, commission, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-k', 'svc-k', 'service', 'Corte', 5000, 'visible', true, 30, '{"kind":"percent","value":40}', 'unit-k', false, now(), now());
INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at) VALUES
  ('org-k', 'mo-k', 'pro-k', 'org-k_pro-k', '["unit-k"]', '["svc-k"]', now(), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-k', 'cust-k', 'client-k', now(), now());
INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id, customer_user_id,
  member_operator_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot, tracking, created_at, updated_at)
VALUES
  ('org-k', 'appt-a', 'unit-k', 'org-k_pro-k', 'mo-k', 'cust-k', 'svc-k', 'client-k', 'pro-k',
   '2030-01-07 13:00+00', '2030-01-07 13:30+00', 'scheduled', 5000, 30, '{}', now(), now()),
  ('org-k', 'appt-b', 'unit-k', 'org-k_pro-k', 'mo-k', 'cust-k', 'svc-k', 'client-k', 'pro-k',
   '2030-01-08 13:00+00', '2030-01-08 13:30+00', 'scheduled', 5000, 30, '{}', now(), now());

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('client-k');
SELECT is_empty($$ UPDATE public.appointments SET service_price_cents_snapshot = 1 WHERE id = 'appt-a' RETURNING id $$,
  'a customer cannot change the price snapshot directly');
SELECT is_empty($$ UPDATE public.appointments SET end_at = '2030-01-07 15:00+00' WHERE id = 'appt-a' RETURNING id $$,
  'a customer cannot stretch the appointment directly');
SELECT is_empty($$ UPDATE public.appointments SET status = 'cancelled' WHERE id = 'appt-a' RETURNING id $$,
  'a customer cannot even cancel by a direct update');

SELECT pg_temp.as_user('other-k');
SELECT is(public.cancel_own_appointment('org-k', 'appt-a'), false,
  'nobody cancels someone else''s appointment');
SELECT is(public.reschedule_own_appointment('org-k', 'appt-a', '2030-01-09 13:00+00'), false,
  'nobody reschedules someone else''s appointment');

SELECT pg_temp.as_user('client-k');
SELECT throws_ok($$ SELECT public.cancel_own_appointment('org-k', 'appt-a', 'staff') $$, '22023', NULL,
  'the cancel actor is limited to customer or system');
SELECT throws_ok($$ SELECT public.reschedule_own_appointment('org-k', 'appt-b', now() - interval '1 hour') $$, '22023', NULL,
  'a customer cannot move an appointment into the past');

SELECT is(public.reschedule_own_appointment('org-k', 'appt-b', '2030-01-09 14:00+00'), true,
  'a customer reschedules their own appointment');
SELECT is(public.cancel_own_appointment('org-k', 'appt-a'), true,
  'a customer cancels their own appointment');
SELECT is(public.cancel_own_appointment('org-k', 'appt-a'), false,
  'cancelling twice is refused');
SELECT is(public.reschedule_own_appointment('org-k', 'appt-a', '2030-01-10 14:00+00'), false,
  'a cancelled appointment cannot be rescheduled');
RESET ROLE;

SELECT results_eq($$ SELECT status, tracking->>'cancelledBy', service_price_cents_snapshot, end_at
  FROM public.appointments WHERE id = 'appt-a' $$,
  $$ VALUES ('cancelled'::text, 'customer'::text, 5000::bigint, '2030-01-07 13:30+00'::timestamptz) $$,
  'cancelling only touches status and tracking');
SELECT ok((SELECT tracking ? 'cancelledAt' AND tracking ? 'cancelledNoticeMinutes' FROM public.appointments WHERE id = 'appt-a'),
  'cancelling records when and with what notice');
SELECT results_eq($$ SELECT status, start_at, end_at, tracking->>'rescheduledBy'
  FROM public.appointments WHERE id = 'appt-b' $$,
  $$ VALUES ('scheduled'::text, '2030-01-09 14:00+00'::timestamptz, '2030-01-09 14:30+00'::timestamptz, 'customer'::text) $$,
  'rescheduling keeps the snapshot duration');

SELECT * FROM finish();
ROLLBACK;
