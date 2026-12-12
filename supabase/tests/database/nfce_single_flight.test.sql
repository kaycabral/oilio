-- NFC-e single flight (20261223130000_nfce_single_flight.sql): a second attempt
-- on the same pending document is refused while the first is in flight, an
-- answer frees it, and every attempt is queued for the recovery sweep.
BEGIN;
SELECT plan(5);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'other', 'owner', '{}', now(), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at) VALUES
  ('org', 'unit-a', 'Loja', 'loja', 'America/Sao_Paulo', 'fixed', 'company',
   '{"postalCode":"01000000","state":"SP","city":"SP","neighborhood":"Sé","street":"Rua A","number":"1","complement":null}',
   '{}', '{"taxId":"11222333000181","companyProfile":{"taxRegime":"simples_nacional"}}', now(), now());
INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, payment_method, closed_at, created_at, updated_at) VALUES
  ('org', 'ord-1', 'unit-a', NULL, 'closed', 0, 0, 0, '[]', 'pix', now(), now(), now());
INSERT INTO public.fiscal_documents (org_id, id, unit_id, order_id, environment, series, number, status, created_by)
  VALUES ('org', 'doc-1', 'unit-a', 'ord-1', 'homologation', 1, 1, 'pending', 'owner');

SELECT lives_ok($$SELECT public.nfce_record_attempt('org', 'doc-1', '11111111111111111111111111111111111111111111', '<a/>', 100)$$, 'the first attempt is recorded');
SELECT isnt((SELECT next_retry_at FROM public.fiscal_documents WHERE id = 'doc-1'), NULL, 'and queued for the recovery sweep');
SELECT throws_ok($$SELECT public.nfce_record_attempt('org', 'doc-1', '22222222222222222222222222222222222222222222', '<b/>', 100)$$, 'P0001', 'issue_in_progress', 'a second attempt in flight is refused');

UPDATE public.fiscal_documents SET status = 'rejected', access_key = NULL WHERE id = 'doc-1';
UPDATE public.fiscal_documents SET status = 'pending' WHERE id = 'doc-1';
SELECT lives_ok($$SELECT public.nfce_record_attempt('org', 'doc-1', '33333333333333333333333333333333333333333333', '<c/>', 100)$$, 'an answered attempt frees the document');
SELECT is((SELECT access_key FROM public.fiscal_documents WHERE id = 'doc-1'), '33333333333333333333333333333333333333333333', 'with the new attempt stored');

SELECT * FROM finish();
ROLLBACK;
