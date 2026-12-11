-- A customer has at most one live subscription per business (#194): the app
-- checked before inserting, so a double submit could store two. Existing
-- duplicates are never deleted here; the migration stops and they are
-- resolved by hand first.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.subscriptions WHERE status IN ('active', 'past_due')
             GROUP BY org_id, customer_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'customers with more than one live subscription; resolve them before this migration';
  END IF;
END
$$;

CREATE UNIQUE INDEX subscriptions_one_live_per_customer
  ON public.subscriptions (org_id, customer_id) WHERE status IN ('active', 'past_due');
