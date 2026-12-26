-- Actual end of an appointment (20261231900000_appointment_actual_end.sql):
-- finishing early records ended_at and frees the rest of the slot, a
-- running-late appointment is extended past its booked end, and without an
-- actual end nothing changes.
BEGIN;
SELECT plan(14);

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
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-s', 'org-s_owner-s', 'owner-s', 'owner', 'active', now(), '{}', now()),
  ('org-s', 'org-s_pro-s', 'pro-s', 'member_operator', 'active', now(), '{}', now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-s', 'unit-s', 'Unit S', 'unit-s', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, commission, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-s', 'svc-s', 'service', 'Corte', 5000, 'visible', true, 30, '{"kind":"percent","value":40}', 'unit-s', false, now(), now());
INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at) VALUES
  ('org-s', 'mo-s', 'pro-s', 'org-s_pro-s', '["unit-s"]', '["svc-s"]', now(), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-s', 'cust-s', 'client-s', now(), now());

INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id, customer_user_id,
  member_operator_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot, created_at, updated_at)
VALUES
  ('org-s', 'appt-early', 'unit-s', 'org-s_pro-s', 'mo-s', 'cust-s', 'svc-s', 'client-s', 'pro-s',
    now() - interval '4 minutes', now() + interval '40 minutes', 'in_service', 5000, 60, now(), now()),
  ('org-s', 'appt-late', 'unit-s', 'org-s_pro-s', 'mo-s', 'cust-s', 'svc-s', 'client-s', 'pro-s',
    now() - interval '65 minutes', now() - interval '35 minutes', 'in_service', 5000, 30, now(), now()),
  ('org-s', 'appt-next', 'unit-s', 'org-s_pro-s', 'mo-s', 'cust-s', 'svc-s', 'client-s', 'pro-s',
    now() - interval '35 minutes', now() - interval '5 minutes', 'scheduled', 5000, 30, now(), now()),
  ('org-s', 'appt-plain', 'unit-s', 'org-s_pro-s', 'mo-s', 'cust-s', 'svc-s', 'client-s', 'pro-s',
    '2030-01-08 13:00+00', '2030-01-08 13:30+00', 'scheduled', 5000, 30, now(), now());

SELECT has_column('public', 'appointments', 'ended_at', 'appointments carry an actual end');
SELECT is((SELECT ended_at FROM public.appointments WHERE id = 'appt-plain'), NULL,
  'an appointment without an actual end keeps ended_at null');

UPDATE public.appointments SET status = 'completed' WHERE id = 'appt-early';
SELECT is((SELECT ended_at FROM public.appointments WHERE id = 'appt-early'), now(),
  'finishing before the booked end records the actual end');

UPDATE public.appointments SET status = 'in_service' WHERE id = 'appt-early';
SELECT is((SELECT ended_at FROM public.appointments WHERE id = 'appt-early'), NULL,
  'undoing the completion clears an early actual end');

SELECT throws_ok($$ UPDATE public.appointments SET ended_at = start_at - interval '1 minute' WHERE id = 'appt-plain' $$,
  '23514', NULL, 'the actual end cannot precede the start');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('pro-s');
SELECT is(public.extend_appointment('org-s', 'appt-late', 15), now() - interval '20 minutes',
  'a running-late appointment is extended past its booked end, even over the next customer');
SELECT is(public.extend_appointment('org-s', 'appt-late', 15), now() - interval '5 minutes',
  'extensions accumulate');
SELECT throws_ok($$ SELECT public.extend_appointment('org-s', 'appt-plain', 15) $$,
  'P0002', NULL, 'only an appointment in service can be extended');
SELECT throws_ok($$ SELECT public.extend_appointment('org-s', 'appt-late', 0) $$,
  '22023', NULL, 'the extension must be a sensible step');
SELECT pg_temp.as_user('client-s');
SELECT throws_ok($$ SELECT public.extend_appointment('org-s', 'appt-late', 15) $$,
  'P0002', NULL, 'a non-member cannot extend an appointment');
RESET ROLE;

SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT public.extend_appointment('org-s', 'appt-late', 15) $$,
  '42501', NULL, 'anon cannot extend appointments');
RESET ROLE;

UPDATE public.appointments SET status = 'completed' WHERE id = 'appt-late';
SELECT is((SELECT ended_at FROM public.appointments WHERE id = 'appt-late'), now() - interval '5 minutes',
  'finishing after the extended end keeps it as the actual end');

UPDATE public.appointments SET start_at = '2030-01-09 13:00+00', end_at = '2030-01-09 13:30+00', status = 'scheduled'
WHERE id = 'appt-late';
SELECT is((SELECT ended_at FROM public.appointments WHERE id = 'appt-late'), NULL,
  'moving an appointment drops its actual end');

SELECT ok(position('ended_at' IN (SELECT prosrc FROM pg_proc WHERE proname = 'public_unit_busy')) > 0,
  'public availability reads the actual end');

SELECT * FROM finish();
ROLLBACK;
