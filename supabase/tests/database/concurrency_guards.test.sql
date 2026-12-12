-- Concurrency guards (20261223120000_concurrency_guards.sql): one open sale per
-- appointment and one charge per subscription period, whatever two requests
-- race to write.
BEGIN;
SELECT plan(4);

SELECT index_is_unique('public', 'orders', 'orders_one_open_per_appointment', 'one open sale per appointment');
SELECT matches(pg_get_indexdef('public.orders_one_open_per_appointment'::regclass), 'open', 'closed and cancelled sales do not count');
SELECT index_is_unique('public', 'charges', 'charges_one_per_period', 'one charge per subscription period');
SELECT has_index('public', 'charges', 'charges_one_per_period', ARRAY['org_id', 'subscription_id', 'period_start_at'], 'keyed by org, subscription and period start');

SELECT * FROM finish();
ROLLBACK;
