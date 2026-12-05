-- Attended is decoupled from paid (20261208130000_appointment_in_service.sql):
-- 'in_service' is a valid status that occupies the slot, customers cancel
-- only scheduled appointments, and undoing a payment keeps the appointment.
BEGIN;
SELECT plan(6);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-s', 'o@s', 'Owner', true, false, now(), now()),
  ('pro-s', 'p@s', 'Pro', true, false, now(), now()),
  ('client-s', 'c@s', 'Client', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-s', 'org-s', 'Org S', 'org-s', 'barbershop', 'owner-s', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, updated_at) VALUES
  ('org-s', 'org-s_owner-s', 'owner-s', 'owner', 'active', now(), '{}', now()),
  ('org-s', 'org-s_pro-s', 'pro-s', 'member_operator', 'active', now(), '{}', now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-s', 'unit-s', 'Unit S', 'unit-s', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, commission, unit_ids, unit_overrides, public_visible, created_at, updated_at) VALUES
  ('org-s', 'svc-s', 'service', 'Corte', 5000, 'visible', true, 30, '{"kind":"percent","value":40}', '["unit-s"]', '{}', false, now(), now());
INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at) VALUES
  ('org-s', 'mo-s', 'pro-s', 'org-s_pro-s', '["unit-s"]', '["svc-s"]', now(), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-s', 'cust-s', 'client-s', now(), now());

SELECT lives_ok($$
  INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id, customer_user_id,
    member_operator_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot, created_at, updated_at)
  VALUES ('org-s', 'appt-in', 'unit-s', 'org-s_pro-s', 'mo-s', 'cust-s', 'svc-s', 'client-s', 'pro-s',
    '2030-01-07 13:00+00', '2030-01-07 13:30+00', 'in_service', 5000, 30, now(), now())
$$, 'in_service is a valid appointment status');

SELECT throws_ok($$
  INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id, customer_user_id,
    member_operator_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot, created_at, updated_at)
  VALUES ('org-s', 'appt-clash', 'unit-s', 'org-s_pro-s', 'mo-s', 'cust-s', 'svc-s', 'client-s', 'pro-s',
    '2030-01-07 13:15+00', '2030-01-07 13:45+00', 'scheduled', 5000, 30, now(), now())
$$, '23P01', NULL, 'an appointment in service occupies the slot');

SELECT throws_ok($$
  INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id, customer_user_id,
    member_operator_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot, created_at, updated_at)
  VALUES ('org-s', 'appt-bad', 'unit-s', 'org-s_pro-s', 'mo-s', 'cust-s', 'svc-s', 'client-s', 'pro-s',
    '2030-01-08 13:00+00', '2030-01-08 13:30+00', 'paid', 5000, 30, now(), now())
$$, '23514', NULL, 'unknown statuses are rejected');

SELECT ok(position('''scheduled''' IN (SELECT prosrc FROM pg_proc WHERE proname = 'undo_close_order')) = 0,
  'undoing a payment no longer rewinds the appointment to scheduled');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('client-s');
UPDATE public.appointments SET status = 'cancelled' WHERE id = 'appt-in';
RESET ROLE;
SELECT is((SELECT status FROM public.appointments WHERE id = 'appt-in'), 'in_service',
  'a customer cannot cancel an appointment already in service');

UPDATE public.appointments SET status = 'scheduled' WHERE id = 'appt-in';
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('client-s');
UPDATE public.appointments SET status = 'cancelled' WHERE id = 'appt-in';
RESET ROLE;
SELECT is((SELECT status FROM public.appointments WHERE id = 'appt-in'), 'cancelled',
  'a customer still cancels a scheduled appointment');

SELECT * FROM finish();
ROLLBACK;
