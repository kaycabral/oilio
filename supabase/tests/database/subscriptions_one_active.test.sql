-- One live subscription per customer (20261222120600_subscriptions_one_active.sql).
BEGIN;
SELECT plan(3);

SELECT has_index('public', 'subscriptions', 'subscriptions_one_live_per_customer', 'the live-subscription index exists');
SELECT is((SELECT indisunique FROM pg_index WHERE indexrelid = 'public.subscriptions_one_live_per_customer'::regclass),
  true, 'it is unique');
SELECT matches(pg_get_indexdef('public.subscriptions_one_live_per_customer'::regclass),
  'WHERE \(status = ANY \(ARRAY\[''active''::text, ''past_due''::text\]\)\)',
  'only live subscriptions count, so cancelled ones can repeat');

SELECT * FROM finish();
ROLLBACK;
