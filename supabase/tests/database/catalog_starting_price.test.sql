-- "A partir de" price (20261231600000_catalog_starting_price.sql): a service
-- may carry a starting price, a product never does, and the public catalog
-- shows the minimum flagged as a starting price.
BEGIN;
SELECT plan(6);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, mobile, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Centro', 'centro', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', true, '5511987654321', now(), now());

SELECT lives_ok($$INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, duration_minutes, unit_id, public_visible, created_at, updated_at)
  VALUES ('org', 'svc-from', 'service', 'Polimento', 20000, 'starting_at', true, 120, 'unit-a', true, now(), now()),
         ('org', 'svc-fixed', 'service', 'Lavagem', 5000, 'visible', true, 60, 'unit-a', true, now(), now()),
         ('org', 'svc-hidden', 'service', 'Vitrificação', 90000, 'on_request', true, 240, 'unit-a', true, now(), now())$$,
  'a service may be priced "a partir de"');
SELECT throws_ok($$INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_stock, unit_id, public_visible, created_at, updated_at)
  VALUES ('org', 'prod-from', 'product', 'Cera', 3000, 'starting_at', true, '{}', 'unit-a', false, now(), now())$$,
  '23514', NULL, 'a product never has a starting price');
SELECT throws_ok($$UPDATE public.catalog_items SET price_visibility = 'whatever' WHERE id = 'svc-fixed'$$,
  '23514', NULL, 'the price visibility stays a closed set');

SELECT results_eq($$SELECT id, price_cents, starting_price FROM public.public_unit_services('org', 'unit-a') ORDER BY id$$,
  $$VALUES ('svc-fixed'::text, 5000::bigint, false), ('svc-from'::text, 20000::bigint, true), ('svc-hidden'::text, NULL::bigint, false)$$,
  'the public catalog shows the starting price as a minimum and still hides a price on request');

SELECT function_privs_are('public', 'public_unit_services', ARRAY['text', 'text'], 'anon', ARRAY['EXECUTE'],
  'anon still reads the public catalog');
SELECT function_privs_are('public', 'public_unit_services', ARRAY['text', 'text'], 'public', ARRAY[]::text[],
  'nobody else gets the public catalog by default');

SELECT * FROM finish();
ROLLBACK;
