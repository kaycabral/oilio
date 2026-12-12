-- Offline sales (20261223100000_order_client_ref.sql): a sale made without
-- network carries the reference the device gave it, so sending it twice keeps
-- one live order per org; a cancelled attempt frees the reference.
BEGIN;
SELECT plan(5);

SELECT has_column('public', 'orders', 'client_ref', 'orders keep the device reference of a sale');
SELECT has_column('public', 'orders', 'offline_sold_at', 'orders keep when an offline sale happened');
SELECT has_index('public', 'orders', 'orders_org_client_ref_key', ARRAY['org_id', 'client_ref'], 'the device reference is indexed per org');
SELECT index_is_unique('public', 'orders', 'orders_org_client_ref_key', 'one live order per device reference');
SELECT matches(
  pg_get_indexdef('public.orders_org_client_ref_key'::regclass),
  'cancelled',
  'a cancelled attempt does not hold the reference'
);

SELECT * FROM finish();
ROLLBACK;
