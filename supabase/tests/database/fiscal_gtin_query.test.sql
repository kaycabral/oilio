-- Fiscal GTIN query slots (20270102000000_fiscal_gtin_query.sql): only the
-- service role takes them, the switch starts off, an org asks only for GTINs of
-- its own catalog, calls keep the interval and stop at the daily cap, and the
-- certificate picked for a GTIN belongs to an org that sells it.
BEGIN;
SELECT plan(18);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-gq', 'o@gq', 'Owner', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-gq-a', 'org-gq-a', 'Org A', 'org-gq-a', 'barbershop', 'owner-gq', '{}', now(), now()),
  ('org-gq-b', 'org-gq-b', 'Org B', 'org-gq-b', 'barbershop', 'owner-gq', '{}', now(), now()),
  ('org-gq-c', 'org-gq-c', 'Org C', 'org-gq-c', 'barbershop', 'owner-gq', '{}', now(), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at)
SELECT org, 'unit-' || org, 'Loja', 'loja', 'America/Sao_Paulo', 'fixed', 'company',
  '{"postalCode":"01001000","state":"SP","city":"Sao Paulo","neighborhood":"Centro","street":"Rua A","number":"1","complement":null}',
  '{}', '{}', now(), now()
FROM unnest(ARRAY['org-gq-a', 'org-gq-b', 'org-gq-c']) org;
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_id, public_visible, gtin14, unit_stock, measure_unit, created_at, updated_at)
SELECT org, 'item-' || org, 'product', 'Item', 0, 'visible', true, 'unit-' || org, false, '07891000100103', '{}', 'un', now(), now()
FROM unnest(ARRAY['org-gq-a', 'org-gq-b', 'org-gq-c']) org;
INSERT INTO public.unit_nfce_settings (org_id, unit_id, certificate_secret_id, certificate_not_after) VALUES
  ('org-gq-a', 'unit-org-gq-a', gen_random_uuid(), now() + interval '1 year'),
  ('org-gq-b', 'unit-org-gq-b', gen_random_uuid(), now() + interval '2 years'),
  ('org-gq-c', 'unit-org-gq-c', NULL, NULL);

SELECT ok(NOT has_function_privilege('anon', 'public.claim_fiscal_gtin_query(text, text)', 'EXECUTE'),
  'anon cannot take a slot');
SELECT ok(NOT has_function_privilege('authenticated', 'public.claim_fiscal_gtin_query(text, text)', 'EXECUTE'),
  'a signed-in user cannot take a slot');
SELECT ok(has_function_privilege('service_role', 'public.claim_fiscal_gtin_query(text, text)', 'EXECUTE'),
  'the service role takes slots');
SELECT ok(NOT has_function_privilege('authenticated', 'public.fiscal_gtin_query_org(text, text)', 'EXECUTE'),
  'a signed-in user cannot pick a certificate');
SELECT ok(has_function_privilege('service_role', 'public.fiscal_gtin_query_org(text, text)', 'EXECUTE'),
  'the service role picks the certificate');
SELECT ok(NOT has_table_privilege('service_role', 'private.fiscal_gtin_query_usage', 'UPDATE'),
  'the service role cannot reset the usage');

SELECT is(public.claim_fiscal_gtin_query('org-gq-a', '7891000100103'), 'disabled',
  'the switch starts off');
SELECT is(public.fiscal_gtin_query_org('07891000100103', 'org-gq-a'), NULL,
  'no certificate is picked while the switch is off');
SELECT throws_ok($$SELECT public.claim_fiscal_gtin_query('org-gq-a', '78910abc')$$, '22023', NULL,
  'a malformed GTIN is refused');

UPDATE private.fiscal_gtin_query_config SET enabled = true, daily_cap = 2, min_interval_ms = 1000;

SELECT is(public.claim_fiscal_gtin_query('org-gq-a', '7899999999999'), 'not_in_catalog',
  'a GTIN outside the org catalog is refused');
SELECT is(public.claim_fiscal_gtin_query('org-gq-a', '7891000100103'), 'ok',
  'a GTIN of the org catalog takes a slot');
SELECT is(public.claim_fiscal_gtin_query('org-gq-a', '07891000100103'), 'throttled',
  'a second call inside the interval waits');
SELECT is(public.claim_fiscal_gtin_query('org-gq-b', '7891000100103'), 'ok',
  'the interval is per org');

UPDATE private.fiscal_gtin_query_usage SET last_call_at = now() - interval '1 minute';
SELECT is(public.claim_fiscal_gtin_query('org-gq-a', '7891000100103'), 'ok',
  'after the interval the next call goes');
UPDATE private.fiscal_gtin_query_usage SET last_call_at = now() - interval '1 minute';
SELECT is(public.claim_fiscal_gtin_query('org-gq-a', '7891000100103'), 'rate_limited',
  'the daily cap stops the org');

SELECT is(public.fiscal_gtin_query_org('07891000100103', 'org-gq-a'), 'org-gq-a',
  'the requesting org answers when it sells the GTIN and has a certificate');
SELECT is(public.fiscal_gtin_query_org('07891000100103', 'org-gq-c'), 'org-gq-b',
  'an org without a certificate is skipped for the newest certificate');
SELECT is(public.fiscal_gtin_query_org('07899999999999'), NULL,
  'nobody answers for a GTIN no org sells');

SELECT * FROM finish();
ROLLBACK;
