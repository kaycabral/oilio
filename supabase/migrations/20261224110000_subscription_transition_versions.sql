-- Subscription transitions write only over the versions the app read: with
-- the expected updated_at of the charge and of the subscription, a change made
-- meanwhile (another click, a sale consuming the plan) raises stale_write and
-- the app decides again from fresh data. Without them it behaves as before.
DROP FUNCTION public.apply_subscription_transition(text, text, jsonb, text, jsonb, jsonb, jsonb);

CREATE FUNCTION public.apply_subscription_transition(
  p_org_id text,
  p_subscription_id text,
  p_subscription_patch jsonb,
  p_charge_id text DEFAULT NULL,
  p_charge_patch jsonb DEFAULT NULL,
  p_new_charge jsonb DEFAULT NULL,
  p_new_subscription jsonb DEFAULT NULL,
  p_charge_expected_at timestamptz DEFAULT NULL,
  p_subscription_expected_at timestamptz DEFAULT NULL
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
    WHERE c.org_id = p_org_id AND c.id = p_charge_id
      AND (p_charge_expected_at IS NULL
        OR date_trunc('milliseconds', c.updated_at) = date_trunc('milliseconds', p_charge_expected_at));
    IF NOT FOUND AND p_charge_expected_at IS NOT NULL THEN
      RAISE EXCEPTION 'stale_write' USING ERRCODE = '40001';
    ELSIF NOT FOUND THEN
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
    WHERE s.org_id = p_org_id AND s.id = p_subscription_id
      AND (p_subscription_expected_at IS NULL
        OR date_trunc('milliseconds', s.updated_at) = date_trunc('milliseconds', p_subscription_expected_at));
    IF NOT FOUND AND p_subscription_expected_at IS NOT NULL THEN
      RAISE EXCEPTION 'stale_write' USING ERRCODE = '40001';
    ELSIF NOT FOUND THEN
      RAISE EXCEPTION 'subscriptions_not_found' USING ERRCODE = 'P0002';
    END IF;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.apply_subscription_transition(text, text, jsonb, text, jsonb, jsonb, jsonb, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_subscription_transition(text, text, jsonb, text, jsonb, jsonb, jsonb, timestamptz, timestamptz) TO authenticated;
