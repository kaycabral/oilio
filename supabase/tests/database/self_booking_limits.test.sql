-- Online booking under per-unit billing (20261214100000_self_booking_limits.sql):
-- a Free unit takes 30 online bookings a month, a paid or held unit has no
-- limit, a turned-away try is counted only when the limit is reached, and a
-- paused unit leaves the public page.
BEGIN;
SELECT plan(11);

CREATE FUNCTION pg_temp.add_unit(org text, unit text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at)
  VALUES (org, unit, unit, unit, 'America/Sao_Paulo', 'appointment', 'informal',
          '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now());
$$;

CREATE FUNCTION pg_temp.book(org text, unit text, n int, channel text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id,
    customer_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot,
    channel, created_at, updated_at)
  SELECT org, unit || '-' || channel || '-' || g, unit, 'org_owner', 'mo', 'cust', 'svc', 'client',
         now() + make_interval(days => g + CASE channel WHEN 'staff' THEN 0 ELSE 100 END),
         now() + make_interval(days => g + CASE channel WHEN 'staff' THEN 0 ELSE 100 END, mins => 30), 'scheduled', 5000, 30,
         channel, now(), now()
  FROM generate_series(1, n) g;
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now()),
  ('client', 'c@t', 'Client', true, true, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org', 'cust', 'client', now(), now());

SELECT pg_temp.add_unit('org', 'u1');
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_id, public_visible, duration_minutes, required_resources, created_at, updated_at) VALUES
  ('org', 'svc', 'service', 'Corte', 5000, 'visible', true, 'u1', true, 30, '[]', now(), now());
INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at) VALUES
  ('org', 'mo', 'owner', 'org_owner', '["u1"]', '["svc"]', now(), now());

SELECT lives_ok($$SELECT public.record_self_booking_blocked('org', 'u1')$$, 'recording is a no-op below the limit');
SELECT is((SELECT count(*)::int FROM public.self_booking_blocked), 0, 'nothing is counted below the limit');

SELECT pg_temp.book('org', 'u1', 30, 'staff');
SELECT is(private.self_booking_quota_reached('org', 'u1'), false, 'bookings made by the team never count');

SELECT pg_temp.book('org', 'u1', 30, 'self_booking');
SELECT is(private.self_booking_quota_reached('org', 'u1'), true, 'a Free unit stops at 30 online bookings a month');
SELECT is((SELECT used::int FROM public.self_booking_status('org', 'u1')), 30, 'the status reports what was used');

SELECT public.record_self_booking_blocked('org', 'u1');
SELECT is((SELECT count(*)::int FROM public.self_booking_blocked WHERE unit_id = 'u1'), 1,
  'a turned-away try is counted once the limit is reached');

INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org', 'u1');
SELECT is(private.self_booking_quota_reached('org', 'u1'), false, 'a held unit has no limit');
DELETE FROM public.unit_billing_holds WHERE unit_id = 'u1';

SELECT pg_temp.add_unit('org', 'u2');
UPDATE public.unit_billing SET status = 'active', stripe_subscription_id = 'sub_u1', payment_due_since = NULL
WHERE org_id = 'org' AND unit_id = 'u1';
SELECT is(private.self_booking_quota_reached('org', 'u1'), false, 'a paid unit has no limit');

UPDATE public.unit_billing SET payment_due_since = now() - interval '15 days'
WHERE org_id = 'org' AND unit_id = 'u2';
SELECT is(private.unit_is_paused('org', 'u2'), true, 'an unpaid unit past its grace period is paused');
SELECT is(private.is_public_unit('org', 'u2'), false, 'a paused unit leaves the public page');

SET LOCAL ROLE anon;
SELECT is((SELECT array_agg(id ORDER BY id) FROM public.units), ARRAY['u1'],
  'anon no longer reads a paused unit');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
