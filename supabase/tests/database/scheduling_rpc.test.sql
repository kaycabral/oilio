-- Scheduling functions (20261201190100_scheduling_rpc.sql): the public
-- self-booking reads expose only published units, without reasons or
-- customer data, and self-booking writes the caller's own appointment with
-- snapshots taken from the database.
BEGIN;
SELECT plan(17);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, mobile, completion_completed, created_at, updated_at) VALUES
  ('owner-a', 'a@t', 'Owner A', true, NULL, false, now(), now()),
  ('pro-a', 'p@t', 'Pro A', true, '5511912345678', false, now(), now()),
  ('client-c', 'c@t', 'Client C', true, NULL, false, now(), now());

INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-a', 'org-a', 'Org A', 'org-a', 'barbershop', 'owner-a', '{}', now(), now());

INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-a', 'org-a_owner-a', 'owner-a', 'owner', 'active', now(), '{}', now()),
  ('org-a', 'org-a_pro-a', 'pro-a', 'member_operator', 'active', now(), '{"canBeBooked":true}', now());

INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, mobile, created_at, updated_at) VALUES
  ('org-a', 'unit-pub', 'Centro', 'centro', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30,"cancellationPolicy":{"enabled":true,"minNoticeMinutes":60},"businessHours":{"monday":{"open":"09:00","close":"18:00"},"tuesday":{"open":"09:00","close":"18:00"},"wednesday":null,"thursday":null,"friday":null,"saturday":null,"sunday":null}}',
   '{"kind":"informal"}', true, '5511987654321', now(), now()),
  ('org-a', 'unit-hidden', 'Oculta', 'oculta', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua B","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', false, NULL, now(), now());

INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, commission, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-a', 'svc-cut', 'service', 'Corte', 6000, 'visible', true, 45, '{"kind":"percent","value":40}',
   'unit-pub', true, now(), now()),
  ('org-a', 'svc-cut-hidden', 'service', 'Corte', 5000, 'visible', true, 30, '{"kind":"percent","value":40}',
   'unit-hidden', true, now(), now()),
  ('org-a', 'svc-secret', 'service', 'Interno', 1000, 'on_request', true, 30, NULL,
   'unit-pub', false, now(), now());

INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at) VALUES
  ('org-a', 'mo-a', 'pro-a', 'org-a_pro-a', '["unit-pub"]', '["svc-cut"]', now(), now());

INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-a', 'cust-other', 'owner-a', now(), now());

INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id, customer_user_id,
  member_operator_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot, created_at, updated_at) VALUES
  ('org-a', 'appt-busy', 'unit-pub', 'org-a_pro-a', 'mo-a', 'cust-other', 'svc-cut', 'owner-a', 'pro-a',
   '2030-01-07 13:00+00', '2030-01-07 13:45+00', 'scheduled', 6000, 45, now(), now());

INSERT INTO public.agenda_blocks (org_id, id, unit_id, kind, member_operation_id, block, created_at, updated_at) VALUES
  ('org-a', 'blk-1', 'unit-pub', 'recurring', NULL,
   '{"reason":"Almoço do Pro","weekday":"monday","open":"12:00","close":"13:00","startAt":null,"endAt":null}', now(), now());

-- anon: published unit only, minimum columns ------------------------------------
SET LOCAL ROLE anon;
SELECT results_eq($$ SELECT id, price_cents, duration_minutes FROM public.public_unit_services('org-a', 'unit-pub') $$,
  $$ VALUES ('svc-cut'::text, 6000::bigint, 45::bigint) $$,
  'public services: published only, resolved for the unit');
SELECT is_empty($$ SELECT 1 FROM public.public_unit_services('org-a', 'unit-hidden') $$,
  'a hidden unit lists no services');
SELECT results_eq($$ SELECT id, name, service_ids FROM public.public_unit_professionals('org-a', 'unit-pub') $$,
  $$ VALUES ('mo-a'::text, 'Pro A'::text, ARRAY['svc-cut']) $$, 'bookable professionals with display name');
SELECT is_empty($$ SELECT 1 FROM public.public_unit_professionals('org-a', 'unit-hidden') $$,
  'a hidden unit lists no professionals');
SELECT results_eq($$ SELECT member_operation_id, start_at FROM public.public_unit_busy('org-a', 'unit-pub', '2030-01-07', '2030-01-08') $$,
  $$ VALUES ('mo-a'::text, '2030-01-07 13:00+00'::timestamptz) $$, 'busy times without customer data');
SELECT results_eq($$ SELECT kind, weekday, open FROM public.public_unit_blocks('org-a', 'unit-pub') $$,
  $$ VALUES ('recurring'::text, 'monday'::text, '12:00'::text) $$, 'blocks without their reason');
SELECT is(public.public_unit_contact('org-a', 'unit-pub'), '5511987654321', 'the published unit WhatsApp');
SELECT is(public.public_unit_contact('org-a', 'unit-hidden'), NULL, 'a hidden unit has no public contact');
SELECT throws_ok($$ SELECT * FROM public.self_book_appointment('org-a', 'unit-pub', 'svc-cut', 'mo-a', 'x', '2030-01-07 15:00+00') $$,
  '42501', NULL, 'anon cannot book');
RESET ROLE;

-- client books ---------------------------------------------------------------
SELECT pg_temp.as_user('client-c');
SET LOCAL ROLE authenticated;
SELECT results_eq($$ SELECT customer_created FROM public.self_book_appointment('org-a', 'unit-pub', 'svc-cut', 'mo-a', 'appt-new', '2030-01-07 16:00+00', '{"source":"ig"}') $$,
  $$ VALUES (true) $$, 'self-booking registers the caller as a customer');
SELECT results_eq($$ SELECT customer_user_id, member_id, member_operator_user_id, end_at, service_price_cents_snapshot,
                            commission_snapshot, cancellation_policy_snapshot
                     FROM public.appointments WHERE id = 'appt-new' $$,
  $$ VALUES ('client-c'::text, 'org-a_pro-a'::text, 'pro-a'::text, '2030-01-07 16:45+00'::timestamptz, 6000::bigint,
             '{"kind":"percent","value":40}'::jsonb, '{"enabled":true,"minNoticeMinutes":60}'::jsonb) $$,
  'snapshots come from the database');
SELECT results_eq($$ SELECT customer_created FROM public.self_book_appointment('org-a', 'unit-pub', 'svc-cut', 'mo-a', 'appt-2', '2030-01-08 15:00+00') $$,
  $$ VALUES (false) $$, 'the customer record is reused');
SELECT throws_ok($$ SELECT * FROM public.self_book_appointment('org-a', 'unit-pub', 'svc-cut', 'mo-a', 'appt-dup', '2030-01-07 13:30+00') $$,
  '23P01', NULL, 'an overlap is refused by appointments_no_double_book');
SELECT throws_ok($$ SELECT * FROM public.self_book_appointment('org-a', 'unit-pub', 'svc-secret', 'mo-a', 'appt-x', '2030-01-09 15:00+00') $$,
  'P0002', NULL, 'an unpublished service is not bookable');
SELECT throws_ok($$ SELECT * FROM public.self_book_appointment('org-a', 'unit-hidden', 'svc-cut', 'mo-a', 'appt-y', '2030-01-09 15:00+00') $$,
  'P0002', NULL, 'a hidden unit is not bookable');
SELECT results_eq($$ SELECT id FROM public.appointments ORDER BY id $$, $$ VALUES ('appt-2'), ('appt-new') $$,
  'the client sees only their own appointments');
SELECT is_empty($$ SELECT 1 FROM public.agenda_blocks $$, 'the client reads no agenda blocks directly');

SELECT * FROM finish();
ROLLBACK;
