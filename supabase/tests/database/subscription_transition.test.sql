-- apply_subscription_transition (20261201200000): subscription and charge
-- change together or not at all, under the caller's RLS.
BEGIN;
SELECT plan(7);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-a', 'a@t', 'Owner A', true, false, now(), now()),
  ('recep-a', 'r@t', 'Recep A', true, false, now(), now()),
  ('client-c', 'c@t', 'Client C', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-a', 'org-a', 'Org A', 'org-a', 'barbershop', 'owner-a', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-a', 'org-a_owner-a', 'owner-a', 'owner', 'active', now(), '{}', now()),
  ('org-a', 'org-a_recep-a', 'recep-a', 'receptionist', 'active', now(), '{}', now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org-a', 'unit-a', 'Centro', 'centro', 'America/Sao_Paulo', 'fixed', 'informal',
   '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', now(), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-a', 'cust-c', 'client-c', now(), now()),
  ('org-a', 'cust-d', 'client-c', now(), now());

CREATE FUNCTION pg_temp.sub(id text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('org_id','org-a','id',id,'unit_id','unit-a','customer_id','cust-c',
    'customer_user_id','client-c','status','active','billing_cycle','monthly','cancel_at_period_end',false,
    'past_due_cycles',0,'past_due_threshold',2,'plan','{}'::jsonb,'current_period','{}'::jsonb,
    'created_at',now(),'updated_at',now())
$$;
CREATE FUNCTION pg_temp.charge(id text, sub text, amount bigint) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('org_id','org-a','id',id,'unit_id','unit-a','subscription_id',sub,
    'customer_id','cust-c','amount_cents',amount,'period_start_at',now(),'period_end_at',now() + interval '1 month',
    'due_date',now(),'status','scheduled','attempts',0,'created_at',now(),'updated_at',now())
$$;

SELECT pg_temp.as_user('owner-a');
SET LOCAL ROLE authenticated;

SELECT lives_ok($$ SELECT public.apply_subscription_transition('org-a', 'sub-1', NULL,
  p_new_subscription => pg_temp.sub('sub-1'), p_new_charge => pg_temp.charge('ch-1', 'sub-1', 5000)) $$,
  'creates a subscription with its first charge');
SELECT results_eq($$ SELECT (SELECT count(*) FROM public.subscriptions)::int, (SELECT count(*) FROM public.charges)::int $$,
  $$ VALUES (1, 1) $$, 'both rows exist');

SELECT throws_ok($$ SELECT public.apply_subscription_transition('org-a', 'sub-2', NULL,
  p_new_subscription => pg_temp.sub('sub-2') || '{"customer_id":"cust-d"}', p_new_charge => pg_temp.charge('ch-2', 'sub-2', -1)) $$,
  '23514', NULL, 'an invalid charge fails the whole call');
SELECT is_empty($$ SELECT id FROM public.subscriptions WHERE id = 'sub-2' $$,
  'no orphan subscription is left behind');

SELECT lives_ok($$ SELECT public.apply_subscription_transition('org-a', 'sub-1', '{"status":"past_due","past_due_cycles":1}',
  'ch-1', '{"status":"failed","attempts":1,"failed_at":"2026-12-01T00:00:00Z"}') $$,
  'marks a charge failed and the subscription overdue together');
SELECT results_eq($$ SELECT s.status, c.status, s.amount_check FROM (SELECT status, 1 AS amount_check FROM public.subscriptions WHERE id = 'sub-1') s,
  (SELECT status FROM public.charges WHERE id = 'ch-1') c $$, $$ VALUES ('past_due'::text, 'failed'::text, 1) $$,
  'both rows changed');

RESET ROLE;
SELECT pg_temp.as_user('recep-a');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.apply_subscription_transition('org-a', 'sub-1', '{"status":"active"}') $$,
  'P0002', NULL, 'without canManageSubscriptions the subscription is not writable');

SELECT * FROM finish();
ROLLBACK;
