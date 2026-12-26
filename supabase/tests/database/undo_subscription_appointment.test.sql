-- Undo (20261224100000_undo_subscription_appointment.sql): usage goes back to
-- the subscription the close charged, not the first active one, and the
-- appointment returns to in service with its sale open again.
BEGIN;
SELECT plan(4);

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-u', 'o@u', 'Owner', true, false, now(), now()),
  ('pro-u', 'p@u', 'Pro', true, false, now(), now()),
  ('client-u', 'c@u', 'Client', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-u', 'org-u', 'Org U', 'org-u', 'barbershop', 'owner-u', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-u', 'org-u_owner-u', 'owner-u', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org-u', 'org-u_pro-u', 'pro-u', 'member_operator', 'active', now(), '{}', now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-u', 'unit-u', 'Unit U', 'unit-u', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-u', 'svc-u', 'service', 'Corte', 5000, 'visible', true, 30, 'unit-u', false, now(), now());
INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at) VALUES
  ('org-u', 'mo-u', 'pro-u', 'org-u_pro-u', '["unit-u"]', '["svc-u"]', now(), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-u', 'cust-u', 'client-u', now(), now());
INSERT INTO public.subscriptions (org_id, id, unit_id, customer_id, status, billing_cycle, cancel_at_period_end, past_due_cycles, past_due_threshold, plan, current_period, created_at, updated_at) VALUES
  ('org-u', 'sub-old', 'unit-u', 'cust-u', 'cancelled', 'monthly', false, 0, 3,
   '{"usageLimit":{"kind":"count","quantity":4}}', '{"startAt":"2026-12-01","endAt":"2027-01-01","consumed":1}', now() - interval '1 day', now()),
  ('org-u', 'sub-new', 'unit-u', 'cust-u', 'active', 'monthly', false, 0, 3,
   '{"usageLimit":{"kind":"count","quantity":4}}', '{"startAt":"2026-12-01","endAt":"2027-01-01","consumed":2}', now(), now());
INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id, customer_user_id,
  member_operator_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot, created_at, updated_at)
VALUES ('org-u', 'appt-u', 'unit-u', 'org-u_pro-u', 'mo-u', 'cust-u', 'svc-u', 'client-u', 'pro-u',
  '2030-01-07 13:00+00', '2030-01-07 13:30+00', 'completed', 5000, 30, now(), now());
INSERT INTO public.orders (org_id, id, unit_id, customer_id, appointment_id, status, discount_cents, subtotal_cents, total_cents, items, closed_at, covered_subscription_id, created_at, updated_at) VALUES
  ('org-u', 'ord-u', 'unit-u', 'cust-u', 'appt-u', 'closed', 0, 0, 0,
   '[{"id":"i1","kind":"service","refId":"svc-u","name":"Corte","quantity":1,"unitPriceCents":5000,"coverage":"subscription"}]',
   now(), 'sub-old', now(), now());

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner-u');
SELECT lives_ok($$SELECT public.undo_close_order('org-u', 'ord-u')$$, 'the owner undoes the sale');
RESET ROLE;

SELECT is((SELECT (current_period ->> 'consumed')::numeric FROM public.subscriptions WHERE id = 'sub-old'), 0::numeric, 'usage goes back to the charged subscription');
SELECT is((SELECT (current_period ->> 'consumed')::numeric FROM public.subscriptions WHERE id = 'sub-new'), 2::numeric, 'and not to the first active one');
SELECT is((SELECT status FROM public.appointments WHERE id = 'appt-u'), 'in_service', 'the appointment is in service again');

SELECT * FROM finish();
ROLLBACK;
