-- Quote sharing (20261211120000_order_quote_sharing.sql): per-org numbers and
-- the public, token-gated read of an open sale.
BEGIN;
SELECT plan(12);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-a', 'a@t', 'Owner A', true, false, now(), now()),
  ('owner-b', 'b@t', 'Owner B', true, false, now(), now()),
  ('client-c', 'c@t', 'Cliente Sigiloso', true, false, now(), now());

INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-a', 'org-a', 'Depósito Alfa', 'deposito-alfa', 'other', 'owner-a', '{}', now(), now()),
  ('org-b', 'org-b', 'Loja Beta', 'loja-beta', 'other', 'owner-b', '{}', now(), now());

INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org-a', 'unit-a', 'Matriz', 'matriz', 'America/Sao_Paulo', 'fixed', 'informal',
   '{"postalCode":"1","state":"PI","city":"Teresina","neighborhood":"C","street":"R"}', '{}', '{}', now(), now()),
  ('org-b', 'unit-b', 'Centro', 'centro', 'America/Sao_Paulo', 'fixed', 'informal',
   '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', now(), now());

INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org-a', 'cust-c', 'client-c', now(), now());

INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, discount_percent, subtotal_cents, total_cents, items, created_at, updated_at, number) VALUES
  ('org-a', 'ord-1', 'unit-a', 'cust-c', 'open', 4500, 10, 45000, 40500, '[
    {"id":"i1","kind":"product","refId":"p1","name":"Areia média","quantity":2.5,"measureUnit":"m3",
     "unitPriceCents":18000,"labelTotalCents":44999,"commission":{"kind":"percentage","value":10},"attributedUserId":"owner-a","coverage":"sale"},
    {"id":"i2","kind":"service","refId":"s1","name":"Plano coberto","quantity":1,"unitPriceCents":5000,
     "commission":null,"attributedUserId":"owner-a","coverage":"subscription"}
  ]', now(), now(), 999);
INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org-a', 'ord-2', 'unit-a', NULL, 'open', 0, 0, 0, '[]', now(), now()),
  ('org-b', 'ord-3', 'unit-b', NULL, 'open', 0, 0, 0, '[]', now(), now());

SELECT results_eq($$ SELECT org_id, number FROM public.orders ORDER BY org_id, number $$,
  $$ VALUES ('org-a'::text, 1), ('org-a'::text, 2), ('org-b'::text, 1) $$,
  'each org numbers its sales from 1, ignoring a number sent on insert');
SELECT throws_ok($$ UPDATE public.orders SET number = 2 WHERE id = 'ord-1' $$,
  '23505', NULL, 'a number is unique within the org');

UPDATE public.orders SET share_token = 'tok_ABCDEFGHIJKLMNOPQRSTUV', sent_at = now() WHERE id = 'ord-1';
UPDATE public.orders SET share_token = 'tok_cancelledcancelledcan', status = 'cancelled' WHERE id = 'ord-2';

SELECT throws_ok($$ UPDATE public.orders SET share_token = 'short' WHERE id = 'ord-3' $$,
  '23514', NULL, 'a share token must be long and url-safe');

SET LOCAL ROLE anon;
SELECT is(public.public_order_quote('tok_ABCDEFGHIJKLMNOPQRSTUV') ->> 'storeName', 'Depósito Alfa',
  'anon reads the quote by its token');
SELECT is((public.public_order_quote('tok_ABCDEFGHIJKLMNOPQRSTUV') ->> 'number')::int, 1,
  'the quote shows the sale number');
SELECT is(jsonb_array_length(public.public_order_quote('tok_ABCDEFGHIJKLMNOPQRSTUV') -> 'items'), 1,
  'plan-covered lines are left out');
SELECT is(public.public_order_quote('tok_ABCDEFGHIJKLMNOPQRSTUV') -> 'items' -> 0 ->> 'measureUnit', 'm3',
  'lines carry quantity and measure unit');
SELECT is(public.public_order_quote('tok_ABCDEFGHIJKLMNOPQRSTUV') -> 'items' -> 0 ->> 'labelTotalCents', '44999',
  'a scale label shows its printed price');
SELECT ok(public.public_order_quote('tok_ABCDEFGHIJKLMNOPQRSTUV')::text NOT LIKE '%Sigiloso%'
  AND public.public_order_quote('tok_ABCDEFGHIJKLMNOPQRSTUV')::text NOT LIKE '%commission%',
  'no customer data and no commissions leak');
SELECT is(public.public_order_quote('tok_cancelledcancelledcan'), NULL, 'a cancelled sale is not shown');
SELECT is(public.public_order_quote('tok_doesnotexistdoesnotex'), NULL, 'an unknown token shows nothing');
SELECT throws_ok($$ SELECT id FROM public.orders $$, '42501', NULL,
  'anon still cannot read orders directly');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
