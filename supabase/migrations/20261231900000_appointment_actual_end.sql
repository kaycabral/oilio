-- Actual end of an appointment (#172). The service duration still books the
-- slot (end_at, guarded by appointments_no_double_book), but the real
-- attendance may end earlier or later:
--   * finishing before the planned end (finish service or closing the sale)
--     records ended_at = now, freeing the rest of the slot for availability;
--   * a running-late appointment is extended by extend_appointment, which moves
--     ended_at past end_at without touching the exclusion constraint, so the
--     agenda shows the overlap with the next customer instead of refusing it.
-- NULL ended_at keeps every previous behaviour.

ALTER TABLE public.appointments ADD COLUMN ended_at timestamptz;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_ended_after_start
  CHECK (ended_at IS NULL OR ended_at >= start_at);

CREATE FUNCTION private.appointment_actual_end()
RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.start_at IS DISTINCT FROM OLD.start_at OR NEW.end_at IS DISTINCT FROM OLD.end_at THEN
    NEW.ended_at := NULL;
  END IF;
  IF NEW.status = 'completed' AND OLD.status IN ('scheduled', 'in_service') THEN
    IF now() < coalesce(NEW.ended_at, NEW.end_at) THEN
      NEW.ended_at := greatest(now(), NEW.start_at);
    END IF;
  ELSIF NEW.status IN ('scheduled', 'in_service') AND OLD.status = 'completed'
    AND NEW.ended_at IS NOT NULL AND NEW.ended_at < NEW.end_at THEN
    NEW.ended_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER appointments_actual_end
  BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION private.appointment_actual_end();

CREATE FUNCTION public.extend_appointment(p_org_id text, p_appointment_id text, p_minutes integer)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_ended_at timestamptz;
BEGIN
  IF p_minutes IS NULL OR p_minutes < 5 OR p_minutes > 120 THEN
    RAISE EXCEPTION 'invalid_extension' USING ERRCODE = '22023';
  END IF;
  UPDATE public.appointments
  SET ended_at = coalesce(ended_at, end_at) + make_interval(mins => p_minutes)
  WHERE org_id = p_org_id AND id = p_appointment_id AND status = 'in_service'
  RETURNING ended_at INTO v_ended_at;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'appointment_not_in_service' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_ended_at;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.extend_appointment(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.extend_appointment(text, text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.public_unit_busy(p_org_id text, p_unit_id text, p_from timestamptz, p_to timestamptz)
RETURNS TABLE (member_operation_id text, start_at timestamptz, end_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.member_operation_id, a.start_at, coalesce(a.ended_at, a.end_at)
  FROM public.appointments a
  JOIN public.member_operations mo ON mo.org_id = a.org_id AND mo.id = a.member_operation_id
  WHERE private.is_public_unit(p_org_id, p_unit_id)
    AND a.org_id = p_org_id
    AND mo.unit_ids ? p_unit_id
    AND a.status <> 'cancelled'
    AND a.start_at >= p_from AND a.start_at <= p_to
$$;
