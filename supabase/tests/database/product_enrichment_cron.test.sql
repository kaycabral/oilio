-- Product enrichment wake-up (20270101980000_product_enrichment_cron.sql):
-- the function is called only when something is due and the token is in Vault;
-- the placeholder rename touches only scan placeholders.
BEGIN;
SELECT plan(12);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

CREATE FUNCTION pg_temp.calls() RETURNS int LANGUAGE sql AS $$
  SELECT count(*)::int FROM net.http_request_queue WHERE url LIKE '%/functions/v1/enrich-products'
$$;

DELETE FROM vault.secrets WHERE name = 'oilio_enrich_token';
DELETE FROM public.product_enrichment_queue;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-pc', 'o@pc', 'Owner', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-pc', 'org-pc', 'Org PC', 'org-pc', 'barbershop', 'owner-pc', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, role_id, status, joined_at, permissions, updated_at) VALUES
  ('org-pc', 'org-pc_owner-pc', 'owner-pc', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org-pc', 'unit-pc', 'Loja', 'loja', 'America/Manaus', 'fixed', 'company',
   '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}', '{}', '{}', now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_id, public_visible, gtin14, unit_stock, measure_unit, created_at, updated_at) VALUES
  ('org-pc', 'scan', 'product', 'Produto 7899000000031', 0, 'visible', true, 'unit-pc', false, '07899000000031', '{}', 'un', now(), now()),
  ('org-pc', 'typed', 'product', 'Shampoo da casa', 0, 'visible', true, 'unit-pc', false, '07899000000031', '{}', 'un', now(), now()),
  ('org-pc', 'other', 'product', 'Produto 7899000000032', 0, 'visible', true, 'unit-pc', false, '07899000000032', '{}', 'un', now(), now());

SELECT is(private.scan_placeholder_name('07899000000031'), 'Produto 7899000000031',
  'the placeholder drops one leading zero, like the scan flow');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-pc');
SELECT is(public.request_product_enrichment('org-pc', '07899000000031'), true,
  'a request still queues without the token in Vault');
RESET ROLE;
SELECT is(pg_temp.calls(), 0, 'without the token nothing is called');

SELECT private.set_enrich_token(repeat('a', 64));
SELECT throws_ok($$ SELECT private.set_enrich_token('short') $$, '22023', NULL,
  'a short token is refused');

UPDATE public.product_enrichment_queue SET next_attempt_at = now() + interval '1 hour';
SELECT is(private.wake_product_enrichment(), false, 'nothing due: no call');
SELECT is(private.wake_product_enrichment('07899000000099'), false, 'a gtin not queued: no call');
SELECT is(pg_temp.calls(), 0, 'the no-op wakes made no request');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-pc');
SELECT is(public.request_product_enrichment('org-pc', '07899000000032'), true,
  'a new request queues the gtin');
RESET ROLE;
SELECT is(pg_temp.calls(), 1, 'and wakes the function for it at once');

INSERT INTO public.products (gtin14, name, source, name_score) VALUES
  ('07899000000031', 'Shampoo Anticaspa 200ml', 'external', 90);
SELECT results_eq(
  $$ SELECT id, name FROM public.catalog_items WHERE org_id = 'org-pc' ORDER BY id $$,
  $$ VALUES ('other'::text, 'Produto 7899000000032'::text),
            ('scan', 'Shampoo Anticaspa 200ml'),
            ('typed', 'Shampoo da casa') $$,
  'naming the product renames only its scan placeholder');

UPDATE public.products SET name = 'Shampoo 200ml' WHERE gtin14 = '07899000000031';
SELECT is((SELECT name FROM public.catalog_items WHERE id = 'scan'), 'Shampoo Anticaspa 200ml',
  'a renamed item is no longer a placeholder and keeps its name');

SELECT is((SELECT count(*)::int FROM cron.job WHERE jobname = 'product-enrichment-wake' AND schedule = '*/5 * * * *'), 1,
  'the wake-up runs every 5 minutes');

SELECT * FROM finish();
ROLLBACK;
