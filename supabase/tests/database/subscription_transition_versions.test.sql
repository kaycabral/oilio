-- Versioned subscription transitions (20261224110000): a transition written
-- over a charge or subscription changed since it was read raises stale_write;
-- one over the version read, or with no version, applies.
BEGIN;
SELECT plan(4);

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-v', 'o@v', 'Owner', true, false, now(), now()),
  ('client-v', 'c@v', 'Client', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-v', 'org-v', 'Org V', 'org-v', 'barbershop', 'owner-v', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-v', 'org-v_owner-v', 'owner-v', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-v', 'unit-v', 'Unit V', 'unit-v', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-v', 'cust-v', 'client-v', now(), now());
INSERT INTO public.subscriptions (org_id, id, unit_id, customer_id, status, billing_cycle, cancel_at_period_end, past_due_cycles, past_due_threshold, plan, current_period, created_at, updated_at) VALUES
  ('org-v', 'sub-v', 'unit-v', 'cust-v', 'active', 'monthly', false, 0, 3, '{}', '{"consumed":0}', now(), '2026-12-01T10:00:00.123456Z');
INSERT INTO public.charges (org_id, id, unit_id, subscription_id, customer_id, amount_cents, period_start_at, period_end_at, due_date, status, attempts, created_at, updated_at) VALUES
  ('org-v', 'chg-v', 'unit-v', 'sub-v', 'cust-v', 5000, '2026-12-01', '2027-01-01', '2026-12-01', 'scheduled', 0, now(), '2026-12-01T10:00:00.654321Z');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner-v');

SELECT throws_ok($$SELECT public.apply_subscription_transition(p_org_id => 'org-v', p_subscription_id => 'sub-v',
  p_subscription_patch => NULL, p_charge_id => 'chg-v', p_charge_patch => '{"status":"failed","attempts":1}'::jsonb,
  p_charge_expected_at => '2026-11-30T00:00:00Z')$$,
  '40001', 'stale_write', 'a charge changed since it was read is not overwritten');
SELECT lives_ok($$SELECT public.apply_subscription_transition(p_org_id => 'org-v', p_subscription_id => 'sub-v',
  p_subscription_patch => NULL, p_charge_id => 'chg-v', p_charge_patch => '{"status":"failed","attempts":1}'::jsonb,
  p_charge_expected_at => (SELECT updated_at FROM public.charges WHERE id = 'chg-v'))$$,
  'the version read applies');
SELECT throws_ok($$SELECT public.apply_subscription_transition(p_org_id => 'org-v', p_subscription_id => 'sub-v',
  p_subscription_patch => '{"status":"past_due"}'::jsonb, p_subscription_expected_at => '2026-11-30T00:00:00Z')$$,
  '40001', 'stale_write', 'a subscription changed since it was read is not overwritten');
SELECT lives_ok($$SELECT public.apply_subscription_transition(p_org_id => 'org-v', p_subscription_id => 'sub-v',
  p_subscription_patch => '{"status":"active"}'::jsonb)$$, 'without versions it behaves as before');

SELECT * FROM finish();
ROLLBACK;
