-- Customer writes check availability in the database, not only in the app
-- (#429): self-booking and rescheduling refuse a start off the unit's grid
-- (business hours and slot step) or over an agenda block, and rescheduling
-- also keeps the cancellation notice window. The rules mirror isStartAtOnGrid
-- and the block conflicts of findAppointmentConflicts.
-- Customers have no UPDATE policy on subscriptions or charges, so their own
-- erasure ends them at once through end_own_subscriptions (the self-service
-- cancel_own_subscription only cancels at period end).

CREATE FUNCTION private.hhmm_minutes(p_value text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_value ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    THEN split_part(p_value, ':', 1)::int * 60 + split_part(p_value, ':', 2)::int END;
$$;

CREATE FUNCTION private.slot_is_open(
  p_org_id text,
  p_unit_id text,
  p_member_operation_id text,
  p_start_at timestamptz,
  p_duration_minutes integer
)
RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE
  unit_row public.units;
  local_start timestamp;
  local_end timestamp;
  local_date date;
  weekday text;
  slot integer;
  start_min integer;
  end_min integer;
  block_end_min integer;
  day_hours jsonb;
BEGIN
  SELECT * INTO unit_row FROM public.units u WHERE u.org_id = p_org_id AND u.id = p_unit_id;
  IF NOT FOUND OR p_start_at < now() THEN
    RETURN false;
  END IF;

  local_start := p_start_at AT TIME ZONE unit_row.timezone;
  local_end := (p_start_at + make_interval(mins => p_duration_minutes)) AT TIME ZONE unit_row.timezone;
  local_date := local_start::date;
  weekday := (ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])
    [extract(dow FROM local_start)::int + 1];
  start_min := extract(hour FROM local_start)::int * 60 + extract(minute FROM local_start)::int;

  IF unit_row.agenda ->> 'mode' = 'appointment' THEN
    slot := CASE WHEN jsonb_typeof(unit_row.agenda -> 'slotMinutes') = 'number'
                 THEN (unit_row.agenda ->> 'slotMinutes')::numeric::int END;
    IF slot IS NULL OR slot <= 0 OR p_duration_minutes <= 0
        OR date_trunc('minute', p_start_at) <> p_start_at THEN
      RETURN false;
    END IF;
    day_hours := unit_row.agenda -> 'businessHours' -> weekday;
    IF NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(CASE jsonb_typeof(day_hours)
             WHEN 'object' THEN jsonb_build_array(day_hours)
             WHEN 'array' THEN day_hours
             ELSE '[]'::jsonb END) r(range)
      CROSS JOIN LATERAL (SELECT private.hhmm_minutes(r.range ->> 'open') AS open_min,
                                 private.hhmm_minutes(r.range ->> 'close') AS close_min) h
      WHERE h.open_min IS NOT NULL AND h.close_min IS NOT NULL
        AND start_min >= h.open_min
        AND start_min + p_duration_minutes <= h.close_min
        AND (start_min - h.open_min) % slot = 0
    ) THEN
      RETURN false;
    END IF;
  END IF;

  block_end_min := CASE WHEN local_end::date = local_date
    THEN extract(hour FROM local_end)::int * 60 + extract(minute FROM local_end)::int
    ELSE 1440 END;

  RETURN NOT EXISTS (
    SELECT 1
    FROM public.agenda_blocks b
    CROSS JOIN LATERAL (
      SELECT CASE
          WHEN b.kind = 'recurring' AND b.block ->> 'weekday' = weekday
            THEN private.hhmm_minutes(b.block ->> 'open')
          WHEN b.kind = 'one_off' AND ((b.block ->> 'startAt')::timestamptz AT TIME ZONE unit_row.timezone)::date = local_date
            THEN extract(hour FROM (b.block ->> 'startAt')::timestamptz AT TIME ZONE unit_row.timezone)::int * 60
               + extract(minute FROM (b.block ->> 'startAt')::timestamptz AT TIME ZONE unit_row.timezone)::int
          WHEN b.kind = 'one_off'
               AND ((b.block ->> 'startAt')::timestamptz AT TIME ZONE unit_row.timezone)::date < local_date
               AND ((b.block ->> 'endAt')::timestamptz AT TIME ZONE unit_row.timezone)::date >= local_date
            THEN 0
        END AS seg_start,
        CASE
          WHEN b.kind = 'recurring' AND b.block ->> 'weekday' = weekday
            THEN private.hhmm_minutes(b.block ->> 'close')
          WHEN b.kind = 'one_off' AND ((b.block ->> 'endAt')::timestamptz AT TIME ZONE unit_row.timezone)::date = local_date
            THEN extract(hour FROM (b.block ->> 'endAt')::timestamptz AT TIME ZONE unit_row.timezone)::int * 60
               + extract(minute FROM (b.block ->> 'endAt')::timestamptz AT TIME ZONE unit_row.timezone)::int
          WHEN b.kind = 'one_off'
               AND ((b.block ->> 'endAt')::timestamptz AT TIME ZONE unit_row.timezone)::date > local_date
               AND ((b.block ->> 'startAt')::timestamptz AT TIME ZONE unit_row.timezone)::date <= local_date
            THEN 1440
        END AS seg_end
    ) s
    WHERE b.org_id = p_org_id AND b.unit_id = p_unit_id
      AND (b.member_operation_id IS NULL OR b.member_operation_id = p_member_operation_id)
      AND s.seg_start IS NOT NULL AND s.seg_end IS NOT NULL AND s.seg_end > s.seg_start
      AND start_min < s.seg_end AND s.seg_start < block_end_min
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.reschedule_own_appointment(
  p_org_id text,
  p_appointment_id text,
  p_start_at timestamptz
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := private.current_uid();
  appt public.appointments;
  policy jsonb;
  notice jsonb;
  min_notice numeric;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_start_at <= now() THEN
    RAISE EXCEPTION 'start_in_past' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO appt FROM public.appointments a
  WHERE a.org_id = p_org_id AND a.id = p_appointment_id
    AND a.customer_user_id = v_uid AND a.status = 'scheduled'
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  policy := appt.cancellation_policy_snapshot;
  IF jsonb_typeof(policy) IS DISTINCT FROM 'object' THEN
    SELECT CASE WHEN u.agenda ->> 'mode' = 'appointment' THEN u.agenda -> 'cancellationPolicy' END
    INTO policy FROM public.units u WHERE u.org_id = p_org_id AND u.id = appt.unit_id;
  END IF;
  notice := policy -> 'minNoticeMinutes';
  min_notice := CASE WHEN jsonb_typeof(notice) = 'number'
                          AND (notice #>> '{}')::numeric = trunc((notice #>> '{}')::numeric)
                          AND (notice #>> '{}')::numeric BETWEEN 0 AND 10080
                     THEN (notice #>> '{}')::numeric ELSE 120 END;
  IF jsonb_typeof(policy -> 'enabled') = 'boolean' AND (policy ->> 'enabled')::boolean
     AND floor(extract(epoch FROM appt.start_at - now()) / 60) < min_notice THEN
    RAISE EXCEPTION 'outside_notice_window' USING ERRCODE = '22023';
  END IF;

  IF NOT private.slot_is_open(p_org_id, appt.unit_id, appt.member_operation_id, p_start_at,
                              appt.service_duration_minutes_snapshot::int) THEN
    RAISE EXCEPTION 'slot_unavailable' USING ERRCODE = '22023';
  END IF;

  UPDATE public.appointments a
  SET start_at = p_start_at,
      end_at = p_start_at + make_interval(mins => a.service_duration_minutes_snapshot::int),
      tracking = coalesce(a.tracking, '{}'::jsonb) || jsonb_build_object(
        'rescheduledAt', private.iso_now(),
        'rescheduledBy', 'customer',
        'rescheduledNoticeMinutes', floor(extract(epoch FROM a.start_at - now()) / 60))
  WHERE a.org_id = p_org_id AND a.id = p_appointment_id;
  RETURN true;
END;
$$;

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
    AND ci.active AND ci.public_visible AND ci.archived_at IS NULL AND ci.unit_id = p_unit_id;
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

  duration := item.duration_minutes;

  IF NOT private.slot_is_open(p_org_id, p_unit_id, pro.id, p_start_at, duration::int) THEN
    RAISE EXCEPTION 'slot_unavailable' USING ERRCODE = '22023';
  END IF;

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
    item.price_cents, duration,
    nullif(item.commission, 'null'::jsonb),
    policy, '{}'::jsonb, p_attribution, 'self_booking',
    now(),
    now());

  RETURN QUERY SELECT cust, created;
END
$function$;

CREATE FUNCTION public.end_own_subscriptions(p_org_id text)
RETURNS TABLE (had_active boolean, cancelled_subscriptions integer, cancelled_charges integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := private.current_uid();
  v_ids text[];
  v_charges integer;
BEGIN
  IF v_uid IS NULL THEN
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
      AND s.customer_user_id = v_uid
      AND s.status IN ('active', 'past_due')
    RETURNING s.id
  )
  SELECT coalesce(array_agg(id), '{}') INTO v_ids FROM cancelled;

  UPDATE public.charges c
  SET status = 'cancelled', last_actor_uid = NULL, updated_at = now()
  WHERE c.org_id = p_org_id
    AND c.subscription_id = ANY (v_ids)
    AND c.status IN ('scheduled', 'recovering');
  GET DIAGNOSTICS v_charges = ROW_COUNT;

  RETURN QUERY SELECT cardinality(v_ids) > 0, cardinality(v_ids), v_charges;
END;
$$;

REVOKE ALL ON FUNCTION private.hhmm_minutes(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.slot_is_open(text, text, text, timestamptz, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.end_own_subscriptions(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_own_subscriptions(text) TO authenticated;
