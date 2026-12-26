-- Product enrichment (20261213100000_product_enrichment.sql): observations and
-- the queue are service-only; a catalog manager queues a GTIN through the RPC.
BEGIN;
SELECT plan(11);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-pe', 'o@pe', 'Owner', true, false, now(), now()),
  ('desk-pe', 'd@pe', 'Desk', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-pe', 'org-pe', 'Org PE', 'org-pe', 'barbershop', 'owner-pe', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, role_id, status, joined_at, permissions, updated_at) VALUES
  ('org-pe', 'org-pe_owner-pe', 'owner-pe', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now()),
  ('org-pe', 'org-pe_desk-pe', 'desk-pe', 'receptionist', NULL, 'active', now(), private.default_permissions('receptionist'), now());
INSERT INTO public.products (gtin14, name, source, name_score) VALUES
  ('07899000000011', 'Well named', 'external', 90);

SELECT throws_ok($$ INSERT INTO public.products (gtin14, name, source, name_score) VALUES ('07899000000012', 'x', 'external', 101) $$,
  '23514', NULL, 'the name score stays within 0..100');
SELECT throws_ok($$ INSERT INTO public.product_observations (gtin14, source, found) VALUES ('123', 'source-a', false) $$,
  '23514', NULL, 'an observation needs a 14-digit gtin');
SELECT throws_ok($$ INSERT INTO public.product_observations (gtin14, source, found) VALUES ('07899000000013', 'Bad Source', false) $$,
  '23514', NULL, 'the source id is a lowercase slug');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-pe');

SELECT throws_ok($$ SELECT * FROM public.product_observations $$, '42501', NULL,
  'signed-in users cannot read observations');
SELECT throws_ok($$ SELECT * FROM public.product_enrichment_queue $$, '42501', NULL,
  'signed-in users cannot read the queue');
SELECT is(public.request_product_enrichment('org-pe', '07899000000014'), true, 'a catalog manager queues a gtin');
SELECT is(public.request_product_enrichment('org-pe', '07899000000014'), false, 'a queued gtin is not queued twice');
SELECT is(public.request_product_enrichment('org-pe', '07899000000011'), false, 'a well-named product is not queued');
SELECT throws_ok($$ SELECT public.request_product_enrichment('org-pe', '789') $$, '22023', NULL,
  'the gtin must have 14 digits');

SELECT pg_temp.as_user('desk-pe');
SELECT throws_ok($$ SELECT public.request_product_enrichment('org-pe', '07899000000015') $$, '42501', NULL,
  'a member without catalog permission cannot queue');

RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.product_enrichment_queue WHERE gtin14 LIKE '078990000000%'), 1,
  'only the allowed request entered the queue');

SELECT * FROM finish();
ROLLBACK;
