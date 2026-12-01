-- apply_subscription_transition: writes a subscription change and its charge
-- change (or the charge it creates), or creates a subscription with its first
-- charge, in one transaction. The transition itself
-- (which status, which period) is decided by the app; this only makes the two
-- writes atomic. SECURITY INVOKER: RLS and grants apply as for direct writes
-- (canManageSubscriptions). Patches carry only the columns to change; the
-- immutable identity columns (org, ids, customer, amounts) are never patched.
CREATE FUNCTION public.apply_subscription_transition(
  p_org_id text,
  p_subscription_id text,
  p_subscription_patch jsonb,
  p_charge_id text DEFAULT NULL,
  p_charge_patch jsonb DEFAULT NULL,
  p_new_charge jsonb DEFAULT NULL,
  p_new_subscription jsonb DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_new_subscription IS NOT NULL THEN
    IF p_new_subscription ->> 'org_id' IS DISTINCT FROM p_org_id
       OR p_new_subscription ->> 'id' IS DISTINCT FROM p_subscription_id THEN
      RAISE EXCEPTION 'subscription_mismatch' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.subscriptions
      SELECT * FROM jsonb_populate_record(NULL::public.subscriptions, p_new_subscription);
  END IF;
  IF p_charge_id IS NOT NULL AND p_charge_patch IS NOT NULL THEN
    UPDATE public.charges AS c
    SET (status, attempts, paid_at, failed_at, failure_reason, last_actor_uid, updated_at, refunded_at) = (SELECT r.status, r.attempts, r.paid_at, r.failed_at, r.failure_reason, r.last_actor_uid, r.updated_at, r.refunded_at
                    FROM jsonb_populate_record(c, p_charge_patch) AS r)
    WHERE c.org_id = p_org_id AND c.id = p_charge_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'charges_not_found' USING ERRCODE = 'P0002';
    END IF;
  END IF;
  IF p_new_charge IS NOT NULL THEN
    IF p_new_charge ->> 'org_id' IS DISTINCT FROM p_org_id
       OR p_new_charge ->> 'subscription_id' IS DISTINCT FROM p_subscription_id THEN
      RAISE EXCEPTION 'charge_mismatch' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.charges SELECT * FROM jsonb_populate_record(NULL::public.charges, p_new_charge);
  END IF;
  IF p_subscription_patch IS NOT NULL THEN
    UPDATE public.subscriptions AS s
    SET (status, billing_cycle, cancel_at_period_end, next_charge_date, past_due_cycles, past_due_threshold, cancellation_reason, cancelled_at, plan, current_period, updated_at) = (SELECT r.status, r.billing_cycle, r.cancel_at_period_end, r.next_charge_date, r.past_due_cycles, r.past_due_threshold, r.cancellation_reason, r.cancelled_at, r.plan, r.current_period, r.updated_at
                    FROM jsonb_populate_record(s, p_subscription_patch) AS r)
    WHERE s.org_id = p_org_id AND s.id = p_subscription_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'subscriptions_not_found' USING ERRCODE = 'P0002';
    END IF;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.apply_subscription_transition(text, text, jsonb, text, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_subscription_transition(text, text, jsonb, text, jsonb, jsonb, jsonb) TO authenticated;
