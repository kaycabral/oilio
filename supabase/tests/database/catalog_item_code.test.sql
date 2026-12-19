-- Per-org catalog item code (20270101900000_catalog_item_code.sql): assigned
-- on insert, sequential per org, unique within the org and never changed.
BEGIN;
SELECT plan(7);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-a', 'org-a', 'A', 'org-a', 'barbershop', 'owner', '{}', now(), now()),
  ('org-b', 'org-b', 'B', 'org-b', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, mobile, created_at, updated_at) VALUES
  ('org-a', 'unit-a', 'A', 'a', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', true, '5511987654321', now(), now()),
  ('org-b', 'unit-b', 'B', 'b', 'America/Sao_Paulo', 'appointment', 'informal',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', true, '5511987654321', now(), now());

INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_stock, unit_id, public_visible, created_at, updated_at) VALUES
  ('org-a', 'a1', 'product', 'Pomada', 3000, 'visible', true, '{}', 'unit-a', false, now(), now()),
  ('org-a', 'a2', 'product', 'Cera', 3000, 'visible', true, '{}', 'unit-a', false, now(), now());
INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_stock, unit_id, public_visible, code, created_at, updated_at) VALUES
  ('org-b', 'b1', 'product', 'Pomada', 3000, 'visible', true, '{}', 'unit-b', false, '000002', now(), now());

SELECT results_eq($$SELECT id, code FROM public.catalog_items WHERE org_id = 'org-a' ORDER BY id$$,
  $$VALUES ('a1'::text, '000001'::text), ('a2'::text, '000002'::text)$$,
  'each new item takes the next code of its org');
SELECT is((SELECT code FROM public.catalog_items WHERE org_id = 'org-b' AND id = 'b1'), '000001',
  'another org counts on its own and a given code is ignored');

UPDATE public.catalog_items SET code = '000999', name = 'Pomada forte' WHERE org_id = 'org-a' AND id = 'a1';
SELECT is((SELECT code FROM public.catalog_items WHERE org_id = 'org-a' AND id = 'a1'), '000001',
  'the code never changes');

SELECT col_is_unique('public', 'catalog_items', ARRAY['org_id', 'code'], 'the code is unique within the org');
SELECT throws_ok($$ALTER TABLE public.catalog_items DISABLE TRIGGER catalog_items_assign_code;
  INSERT INTO public.catalog_items (org_id, id, kind, name, price_cents, price_visibility, active, unit_stock, unit_id, public_visible, code, created_at, updated_at)
  VALUES ('org-a', 'a3', 'product', 'Gel', 3000, 'visible', true, '{}', 'unit-a', false, '000002', now(), now())$$,
  '23505', NULL, 'the database refuses a repeated code in the org');

SELECT is((SELECT count(*)::int FROM public.catalog_items WHERE code !~ '^[0-9]{6,}$'), 0,
  'every item, old ones included, has a code');

SELECT is((SELECT count(*)::int FROM public.catalog_items ci
  WHERE ci.code ~ '^[0-9]+$' AND ci.code::bigint > (
    SELECT c.last_number FROM private.catalog_item_code_counters c WHERE c.org_id = ci.org_id)), 0,
  'the counter is never behind the codes already taken');

SELECT * FROM finish();
ROLLBACK;
