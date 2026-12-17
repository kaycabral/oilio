-- Customers no longer UPDATE appointments directly: the old policy let them
-- change any column while the appointment was scheduled (#426). Cancelling
-- and rescheduling their own appointment go through these functions, which
-- touch only status/tracking and start/end.

DROP POLICY "appointments: customer cancels own" ON public.appointments;

CREATE FUNCTION private.iso_now() RETURNS text
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
$$;

CREATE FUNCTION public.cancel_own_appointment(
  p_org_id text,
  p_appointment_id text,
  p_cancelled_by text DEFAULT 'customer'
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := private.current_uid();
  v_minutes numeric;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_cancelled_by NOT IN ('customer', 'system') THEN
    RAISE EXCEPTION 'invalid_actor' USING ERRCODE = '22023';
  END IF;

  UPDATE public.appointments a
  SET status = 'cancelled',
      tracking = coalesce(a.tracking, '{}'::jsonb) || jsonb_build_object(
        'cancelledAt', private.iso_now(),
        'cancelledBy', p_cancelled_by,
        'cancelledNoticeMinutes',
          CASE WHEN p_cancelled_by = 'system'
            THEN greatest(0, round(extract(epoch FROM a.start_at - now()) / 60))
            ELSE floor(extract(epoch FROM a.start_at - now()) / 60)
          END)
  WHERE a.org_id = p_org_id
    AND a.id = p_appointment_id
    AND a.customer_user_id = v_uid
    AND a.status = 'scheduled';
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.reschedule_own_appointment(
  p_org_id text,
  p_appointment_id text,
  p_start_at timestamptz
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := private.current_uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_start_at <= now() THEN
    RAISE EXCEPTION 'start_in_past' USING ERRCODE = '22023';
  END IF;

  UPDATE public.appointments a
  SET start_at = p_start_at,
      end_at = p_start_at + make_interval(mins => a.service_duration_minutes_snapshot::int),
      tracking = coalesce(a.tracking, '{}'::jsonb) || jsonb_build_object(
        'rescheduledAt', private.iso_now(),
        'rescheduledBy', 'customer',
        'rescheduledNoticeMinutes', floor(extract(epoch FROM a.start_at - now()) / 60))
  WHERE a.org_id = p_org_id
    AND a.id = p_appointment_id
    AND a.customer_user_id = v_uid
    AND a.status = 'scheduled';
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION private.iso_now() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_own_appointment(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reschedule_own_appointment(text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_own_appointment(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reschedule_own_appointment(text, text, timestamptz) TO authenticated;
