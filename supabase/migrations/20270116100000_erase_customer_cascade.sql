-- LGPD erasure cascade (#559): cancelling a subject's subscriptions, pending
-- charges and future appointments in one org runs as set-based UPDATEs, so no
-- Data API row cap can leave part of it behind.
-- erase_customer_cascade runs as the caller (the org's RLS decides what it may
-- cancel); cancel_own_future_appointments is the subject's own path, since
-- customers can only cancel their appointments one by one through RLS.

CREATE FUNCTION public.erase_customer_cascade(
  p_org_id text,
  p_user_id text,
  p_actor_uid text DEFAULT NULL
)
RETURNS TABLE (
  had_active boolean,
  cancelled_subscriptions integer,
  cancelled_charges integer,
  cancelled_appointments integer
)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_ids text[];
  v_charges integer;
  v_appointments integer;
BEGIN
  IF private.current_uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  WITH cancelled AS (
    UPDATE public.subscriptions s
    SET status = 'cancelled',
        cancel_at_period_end = false,
        cancelled_at = now(),
        next_charge_date = NULL,
        updated_at = now()
    WHERE s.org_id = p_org_id
      AND s.customer_user_id = p_user_id
      AND s.status IN ('active', 'past_due')
    RETURNING s.id
  )
  SELECT coalesce(array_agg(id), '{}') INTO v_ids FROM cancelled;

  UPDATE public.charges c
  SET status = 'cancelled', last_actor_uid = p_actor_uid, updated_at = now()
  WHERE c.org_id = p_org_id
    AND c.subscription_id = ANY (v_ids)
    AND c.status IN ('scheduled', 'recovering');
  GET DIAGNOSTICS v_charges = ROW_COUNT;

  UPDATE public.appointments a
  SET status = 'cancelled',
      updated_at = now(),
      tracking = coalesce(a.tracking, '{}'::jsonb) || jsonb_build_object(
        'cancelledAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'cancelledBy', 'system',
        'cancelledNoticeMinutes', greatest(0, round(extract(epoch FROM a.start_at - now()) / 60)))
  WHERE a.org_id = p_org_id
    AND a.customer_user_id = p_user_id
    AND a.status IN ('scheduled', 'in_service')
    AND a.start_at > now();
  GET DIAGNOSTICS v_appointments = ROW_COUNT;

  RETURN QUERY SELECT cardinality(v_ids) > 0, cardinality(v_ids), v_charges, v_appointments;
END;
$$;

CREATE FUNCTION public.cancel_own_future_appointments(p_org_id text)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := private.current_uid();
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  UPDATE public.appointments a
  SET status = 'cancelled',
      tracking = coalesce(a.tracking, '{}'::jsonb) || jsonb_build_object(
        'cancelledAt', private.iso_now(),
        'cancelledBy', 'system',
        'cancelledNoticeMinutes', greatest(0, round(extract(epoch FROM a.start_at - now()) / 60)))
  WHERE a.org_id = p_org_id
    AND a.customer_user_id = v_uid
    AND a.status = 'scheduled'
    AND a.start_at > now();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.erase_customer_cascade(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_own_future_appointments(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erase_customer_cascade(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_own_future_appointments(text) TO authenticated;

-- customer_ids_in_unit returns one row per customer, which the Data API caps
-- at max_rows: a stable order lets the app read it in pages.
CREATE OR REPLACE FUNCTION public.customer_ids_in_unit(p_org_id text, p_unit_id text) RETURNS SETOF text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT c.id
  FROM public.customers c
  WHERE c.org_id = p_org_id
    AND (
      c.home_unit_id = p_unit_id
      OR EXISTS (SELECT 1 FROM public.appointments a
                 WHERE a.org_id = c.org_id AND a.customer_id = c.id AND a.unit_id = p_unit_id)
      OR EXISTS (SELECT 1 FROM public.orders o
                 WHERE o.org_id = c.org_id AND o.customer_id = c.id AND o.unit_id = p_unit_id)
      OR EXISTS (SELECT 1 FROM public.subscriptions s
                 WHERE s.org_id = c.org_id AND s.customer_id = c.id AND s.unit_id = p_unit_id)
      OR (
        c.home_unit_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.org_id = c.org_id AND a.customer_id = c.id)
        AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.org_id = c.org_id AND o.customer_id = c.id)
        AND NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.org_id = c.org_id AND s.customer_id = c.id)
      )
    )
  ORDER BY c.id
$$;
REVOKE EXECUTE ON FUNCTION public.customer_ids_in_unit(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_ids_in_unit(text, text) TO authenticated, service_role;
