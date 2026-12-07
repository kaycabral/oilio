-- Online booking under per-unit billing (#240, stage 4):
-- - a unit on Free takes up to 30 online bookings a month; past that the
--   public page sends customers to WhatsApp and each blocked try is counted
--   for the owner;
-- - a paused unit (unpaid past the grace period in a multi-unit org) leaves
--   the public page.
-- The plan rules mirror src/domain/billing/unit-plan.ts (GRACE_DAYS = 14).

ALTER TABLE public.appointments
  ADD COLUMN channel text NOT NULL DEFAULT 'staff'
  CONSTRAINT appointments_channel_check CHECK (channel IN ('staff', 'self_booking'));

CREATE FUNCTION private.active_unit_count(p_org_id text) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*) FROM public.units u WHERE u.org_id = p_org_id AND u.archived_at IS NULL
$$;

-- A unit that runs on a paid plan: held, paying, or still inside the grace
-- period of a debt (a single unit keeps that grace only when past due).
CREATE FUNCTION private.unit_runs_paid(p_org_id text, p_unit_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
           SELECT 1 FROM public.unit_billing_holds h
           WHERE h.org_id = p_org_id AND h.unit_id = p_unit_id)
      OR EXISTS (
           SELECT 1 FROM public.unit_billing b
           WHERE b.org_id = p_org_id AND b.unit_id = p_unit_id
             AND (b.status IN ('active', 'trialing')
                  OR (b.payment_due_since > now() - interval '14 days'
                      AND (b.status = 'past_due' OR private.active_unit_count(p_org_id) >= 2))))
$$;

-- An unpaid unit of a multi-unit org past its grace period.
CREATE FUNCTION private.unit_is_paused(p_org_id text, p_unit_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.active_unit_count(p_org_id) >= 2
     AND NOT EXISTS (
           SELECT 1 FROM public.unit_billing_holds h
           WHERE h.org_id = p_org_id AND h.unit_id = p_unit_id)
     AND EXISTS (
           SELECT 1 FROM public.unit_billing b
           WHERE b.org_id = p_org_id AND b.unit_id = p_unit_id
             AND b.status NOT IN ('active', 'trialing')
             AND b.payment_due_since <= now() - interval '14 days')
$$;

-- Online bookings the unit took this calendar month, in its own timezone.
CREATE FUNCTION private.self_booking_count(p_org_id text, p_unit_id text) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*)
  FROM public.appointments a
  JOIN public.units u ON u.org_id = a.org_id AND u.id = a.unit_id
  WHERE a.org_id = p_org_id AND a.unit_id = p_unit_id AND a.channel = 'self_booking'
    AND a.created_at >= (date_trunc('month', now() AT TIME ZONE u.timezone) AT TIME ZONE u.timezone)
$$;

CREATE FUNCTION private.self_booking_quota_reached(p_org_id text, p_unit_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT NOT private.unit_runs_paid(p_org_id, p_unit_id)
     AND private.self_booking_count(p_org_id, p_unit_id) >= 30
$$;

REVOKE EXECUTE ON FUNCTION private.active_unit_count(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION private.unit_runs_paid(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION private.unit_is_paused(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION private.self_booking_count(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION private.self_booking_quota_reached(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.unit_is_paused(text, text) TO anon, authenticated;

-- What the public page and the owner read.
CREATE FUNCTION public.self_booking_status(p_org_id text, p_unit_id text)
RETURNS TABLE (quota_reached boolean, used bigint, quota bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.self_booking_quota_reached(p_org_id, p_unit_id),
         private.self_booking_count(p_org_id, p_unit_id),
         CASE WHEN private.unit_runs_paid(p_org_id, p_unit_id) THEN NULL ELSE 30 END
  WHERE private.is_public_unit(p_org_id, p_unit_id) OR private.is_member(p_org_id)
$$;
REVOKE EXECUTE ON FUNCTION public.self_booking_status(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.self_booking_status(text, text) TO anon, authenticated;

-- Tries the Free limit turned away. No customer data, just when.
CREATE TABLE public.self_booking_blocked (
  org_id text NOT NULL,
  unit_id text NOT NULL,
  id bigint GENERATED ALWAYS AS IDENTITY,
  blocked_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT self_booking_blocked_pkey PRIMARY KEY (id),
  CONSTRAINT self_booking_blocked_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE CASCADE
);
CREATE INDEX self_booking_blocked_unit_idx ON public.self_booking_blocked (org_id, unit_id, blocked_at);

ALTER TABLE public.self_booking_blocked ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.self_booking_blocked FROM anon, authenticated;
GRANT SELECT ON public.self_booking_blocked TO authenticated;
CREATE POLICY "self_booking_blocked: members read" ON public.self_booking_blocked
  FOR SELECT TO authenticated USING (private.is_member(org_id));

-- Counts a turned-away try; only when the limit really is reached.
CREATE FUNCTION public.record_self_booking_blocked(p_org_id text, p_unit_id text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.self_booking_blocked (org_id, unit_id)
  SELECT p_org_id, p_unit_id
  WHERE private.is_public_unit(p_org_id, p_unit_id)
    AND private.self_booking_quota_reached(p_org_id, p_unit_id)
$$;
REVOKE EXECUTE ON FUNCTION public.record_self_booking_blocked(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_self_booking_blocked(text, text) TO anon, authenticated;

-- A paused unit leaves the public page.
CREATE OR REPLACE FUNCTION private.is_public_unit(p_org_id text, p_unit_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.units u
    WHERE u.org_id = p_org_id AND u.id = p_unit_id
      AND u.public_visible IS TRUE AND u.archived_at IS NULL
  ) AND NOT private.unit_is_paused(p_org_id, p_unit_id)
$$;

DROP POLICY "units: public when visible" ON public.units;
CREATE POLICY "units: public when visible" ON public.units FOR SELECT TO anon
  USING (public_visible IS TRUE AND archived_at IS NULL AND NOT private.unit_is_paused(org_id, id));


CREATE OR REPLACE FUNCTION public.self_book_appointment(p_org_id text, p_unit_id text, p_service_id text, p_member_operation_id text, p_appointment_id text, p_start_at timestamp with time zone, p_attribution jsonb DEFAULT NULL::jsonb)
 RETURNS TABLE(customer_id text, customer_created boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  caller text := private.current_uid();
  unit_row public.units;
  item public.catalog_items;
  pro public.member_operations;
  override jsonb;
  duration bigint;
  policy jsonb;
  notice jsonb;
  cust text;
  created boolean := false;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO unit_row FROM public.units u
  WHERE u.org_id = p_org_id AND u.id = p_unit_id AND u.public_visible IS TRUE AND u.archived_at IS NULL
    AND NOT private.unit_is_paused(p_org_id, p_unit_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unit not bookable' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('self-booking:' || p_org_id || ':' || p_unit_id));
  IF private.self_booking_quota_reached(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'self_booking_quota_reached' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO item FROM public.catalog_items ci
  WHERE ci.org_id = p_org_id AND ci.id = p_service_id AND ci.kind = 'service'
    AND ci.active AND ci.public_visible AND ci.archived_at IS NULL AND ci.unit_ids ? p_unit_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'service not bookable' USING ERRCODE = 'P0002';
  END IF;

  SELECT mo.* INTO pro FROM public.member_operations mo
  JOIN public.users u ON u.uid = mo.user_id
  WHERE mo.org_id = p_org_id AND mo.id = p_member_operation_id
    AND mo.unit_ids ? p_unit_id AND mo.catalog_service_ids ? p_service_id
    AND u.anonymized_at IS NULL AND char_length(btrim(coalesce(u.mobile, ''))) > 0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'professional not bookable' USING ERRCODE = 'P0002';
  END IF;

  override := coalesce(item.unit_overrides -> p_unit_id, '{}'::jsonb);
  duration := coalesce((override ->> 'durationMinutes')::bigint, item.duration_minutes);

  notice := CASE WHEN unit_row.agenda ->> 'mode' = 'appointment'
                 THEN unit_row.agenda -> 'cancellationPolicy' -> 'minNoticeMinutes' END;
  policy := jsonb_build_object(
    'enabled', CASE WHEN unit_row.agenda ->> 'mode' = 'appointment'
                         AND jsonb_typeof(unit_row.agenda -> 'cancellationPolicy' -> 'enabled') = 'boolean'
                    THEN (unit_row.agenda -> 'cancellationPolicy' ->> 'enabled')::boolean ELSE false END,
    'minNoticeMinutes', CASE WHEN jsonb_typeof(notice) = 'number'
                                  AND (notice #>> '{}')::numeric = trunc((notice #>> '{}')::numeric)
                                  AND (notice #>> '{}')::numeric BETWEEN 0 AND 10080
                             THEN notice ELSE '120'::jsonb END);

  PERFORM pg_advisory_xact_lock(hashtext('customer:' || p_org_id || ':' || caller));
  SELECT c.id INTO cust FROM public.customers c
  WHERE c.org_id = p_org_id AND c.user_id = caller LIMIT 1;
  IF cust IS NULL THEN
    cust := gen_random_uuid()::text;
    created := true;
    INSERT INTO public.customers (org_id, id, user_id, acquisition, created_at, updated_at)
    VALUES (p_org_id, cust, caller, p_attribution, now(), now());
    INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (caller, p_org_id, now())
    ON CONFLICT DO NOTHING;
  END IF;

  INSERT INTO public.appointments (
    org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id,
    customer_user_id, member_operator_user_id, start_at, end_at, status,
    service_price_cents_snapshot, service_duration_minutes_snapshot,
    commission_snapshot, cancellation_policy_snapshot, tracking, attribution,
    channel, created_at, updated_at)
  VALUES (
    p_org_id, p_appointment_id, p_unit_id, pro.member_id, pro.id, cust, item.id,
    caller, pro.user_id, p_start_at, p_start_at + make_interval(mins => duration::int), 'scheduled',
    coalesce((override ->> 'priceCents')::bigint, item.price_cents), duration,
    nullif(CASE WHEN override ? 'commission' THEN override -> 'commission' ELSE item.commission END, 'null'::jsonb),
    policy, '{}'::jsonb, p_attribution, 'self_booking',
    now(),
    now());

  RETURN QUERY SELECT cust, created;
END
$function$
;

