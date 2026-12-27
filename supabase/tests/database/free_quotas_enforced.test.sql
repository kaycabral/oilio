-- Free limits on the catalog, categories, plans and subscribers
-- (20261220120200_free_quotas_enforced.sql): a staff write past the limit is
-- refused on INSERT and when a row comes back; a paid org and the service role
-- are not limited.
BEGIN;
SELECT plan(19);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-fq', 'o@fq', 'Owner', true, true, now(), now()),
  ('client-fq1', 'c1@fq', 'Ana', true, true, now(), now()),
  ('client-fq2', 'c2@fq', 'Bia', true, true, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-fq', 'org-fq', 'Org FQ', 'org-fq', 'barbershop', 'owner-fq', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-fq', 'org-fq_owner-fq', 'owner-fq', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at)
VALUES ('org-fq', 'u-fq', 'u-fq', 'u-fq', 'America/Sao_Paulo', 'appointment', 'informal',
  '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-fq', 'cust-1', 'client-fq1', now(), now()),
  ('org-fq', 'cust-2', 'client-fq2', now(), now());
UPDATE public.free_quotas SET max_count = 1
  WHERE quota IN ('catalogItems', 'categories', 'plans', 'subscriptions');
UPDATE public.free_quotas SET max_count = 2 WHERE quota = 'customers';

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000',
    'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;
CREATE FUNCTION pg_temp.item(p_id text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active,
    unit_stock, unit_id, public_visible, created_at, updated_at)
  VALUES ('org-fq', p_id, 'product', p_id, 100, 'visible', true, '{}', 'u-fq', false, now(), now());
$$;
CREATE FUNCTION pg_temp.category(p_id text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.categories (org_id, id, name, active, unit_ids, created_at, updated_at)
  VALUES ('org-fq', p_id, p_id, true, '["u-fq"]', now(), now());
$$;
CREATE FUNCTION pg_temp.plan(p_id text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.subscription_plans (org_id, id, unit_id, name, price_cents, billing_cycle, active,
    usage_limit_kind, usage_limit, included_item_ids, included_category_ids, created_at, updated_at)
  VALUES ('org-fq', p_id, 'u-fq', p_id, 100, 'monthly', true, 'unlimited', '{}', '[]', '[]', now(), now());
$$;
CREATE FUNCTION pg_temp.subscription(p_id text, p_customer text, p_status text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.subscriptions (org_id, id, unit_id, customer_id, status, billing_cycle,
    cancel_at_period_end, past_due_cycles, past_due_threshold, plan, current_period, created_at, updated_at)
  VALUES ('org-fq', p_id, 'u-fq', p_customer, p_status, 'monthly', false, 0, 3, '{}', '{}', now(), now());
$$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner-fq');

SELECT lives_ok($$ SELECT pg_temp.item('item-1') $$, 'an item within the limit is created');
SELECT throws_ok($$ SELECT pg_temp.item('item-2') $$, '54000', NULL, 'an item past the limit is refused');
SELECT lives_ok($$ SELECT pg_temp.category('cat-1') $$, 'a category within the limit is created');
SELECT throws_ok($$ SELECT pg_temp.category('cat-2') $$, '54000', NULL, 'a category past the limit is refused');
SELECT lives_ok($$ SELECT pg_temp.plan('plan-1') $$, 'a plan within the limit is created');
SELECT throws_ok($$ SELECT pg_temp.plan('plan-2') $$, '54000', NULL, 'a plan past the limit is refused');
SELECT lives_ok($$ SELECT pg_temp.subscription('sub-1', 'cust-1', 'active') $$, 'a subscriber within the limit is added');
SELECT throws_ok($$ SELECT pg_temp.subscription('sub-2', 'cust-2', 'past_due') $$, '54000', NULL,
  'a past-due subscriber counts toward the limit');

UPDATE public.catalog_items SET archived_at = now() WHERE org_id = 'org-fq' AND id = 'item-1';
SELECT lives_ok($$ SELECT pg_temp.item('item-2') $$, 'archiving an item frees its place');
SELECT throws_ok($$ UPDATE public.catalog_items SET archived_at = NULL WHERE org_id = 'org-fq' AND id = 'item-1' $$,
  '54000', NULL, 'restoring an item past the limit is refused');
SELECT lives_ok($$ UPDATE public.catalog_items SET name = 'renamed' WHERE org_id = 'org-fq' AND id = 'item-2' $$,
  'editing a counted item is not a new entry');

UPDATE public.categories SET archived_at = now() WHERE org_id = 'org-fq' AND id = 'cat-1';
SELECT lives_ok($$ SELECT pg_temp.category('cat-2') $$, 'archiving a category frees its place');
SELECT throws_ok($$ UPDATE public.categories SET archived_at = NULL WHERE org_id = 'org-fq' AND id = 'cat-1' $$,
  '54000', NULL, 'restoring a category past the limit is refused');

UPDATE public.subscriptions SET status = 'cancelled' WHERE org_id = 'org-fq' AND id = 'sub-1';
SELECT lives_ok($$ SELECT pg_temp.subscription('sub-2', 'cust-2', 'active') $$, 'a cancelled subscriber frees a place');
SELECT throws_ok($$ UPDATE public.subscriptions SET status = 'active' WHERE org_id = 'org-fq' AND id = 'sub-1' $$,
  '54000', NULL, 'a subscription active again past the limit is refused');
SELECT lives_ok($$ UPDATE public.subscriptions SET status = 'past_due' WHERE org_id = 'org-fq' AND id = 'sub-2' $$,
  'moving between counted statuses is not a new entry');

UPDATE public.customers SET deactivated_at = now() WHERE org_id = 'org-fq' AND id = 'cust-1';
SELECT lives_ok($$ SELECT public.register_customer('org-fq', 'Caio', '5583911119001') $$, 'a deleted customer frees a place');
SELECT throws_ok($$ UPDATE public.customers SET deactivated_at = NULL WHERE org_id = 'org-fq' AND id = 'cust-1' $$,
  '54000', NULL, 'reactivating a customer past the limit is refused');

RESET ROLE;
INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES ('org-fq', 'u-fq');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner-fq');
SELECT lives_ok($$ SELECT pg_temp.item('item-3'), pg_temp.category('cat-3'), pg_temp.plan('plan-2') $$,
  'an org with a paid unit is not limited');

SELECT * FROM finish();
ROLLBACK;
