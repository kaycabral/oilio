-- Scheduling functions (ADR 0021): the public self-booking page and the
-- customer's own booking need rows RLS keeps from them (the org's
-- professionals, their busy times, the catalog's unit overrides). Each read
-- returns only what the page shows, and only for a unit that is published
-- (public_visible, not archived): no customer data, no ids beyond the
-- professional and service ids the booking flow posts back.

CREATE FUNCTION private.is_public_unit(p_org_id text, p_unit_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.units u
    WHERE u.org_id = p_org_id AND u.id = p_unit_id
      AND u.public_visible IS TRUE AND u.archived_at IS NULL
  )
$$;

REVOKE EXECUTE ON FUNCTION private.is_public_unit(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_public_unit(text, text) TO anon, authenticated;

-- The bookable services of a published unit, resolved for that unit
-- (`resolveCatalogItemForUnit`): the price is hidden when it is on request.
CREATE FUNCTION public.public_unit_services(p_org_id text, p_unit_id text)
RETURNS TABLE (
  id text, name text, category_id text, category_name text,
  price_cents bigint, duration_minutes bigint, required_resources text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT ci.id, ci.name, ci.category_id,
         (SELECT c.name FROM public.categories c
          WHERE c.org_id = ci.org_id AND c.id = ci.category_id AND c.archived_at IS NULL),
         CASE WHEN ci.price_visibility = 'on_request' THEN NULL
              ELSE coalesce((ci.unit_overrides -> p_unit_id ->> 'priceCents')::bigint, ci.price_cents) END,
         coalesce((ci.unit_overrides -> p_unit_id ->> 'durationMinutes')::bigint, ci.duration_minutes),
         coalesce(ARRAY(SELECT jsonb_array_elements_text(
                    CASE WHEN jsonb_typeof(ci.required_resources) = 'array' THEN ci.required_resources ELSE '[]'::jsonb END)),
                  '{}')
  FROM public.catalog_items ci
  WHERE private.is_public_unit(p_org_id, p_unit_id)
    AND ci.org_id = p_org_id AND ci.kind = 'service'
    AND ci.active AND ci.public_visible AND ci.archived_at IS NULL
    AND ci.unit_ids ? p_unit_id
  ORDER BY ci.name
$$;

-- The professionals a published unit takes bookings for: operational
-- (`deriveOperationalStatus`: a mobile, at least one unit and one service),
-- with the display name and the services each one performs.
CREATE FUNCTION public.public_unit_professionals(p_org_id text, p_unit_id text)
RETURNS TABLE (id text, name text, service_ids text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT mo.id,
         coalesce(nullif(btrim(u.display_name), ''), 'Profissional'),
         ARRAY(SELECT jsonb_array_elements_text(mo.catalog_service_ids))
  FROM public.member_operations mo
  JOIN public.users u ON u.uid = mo.user_id
  WHERE private.is_public_unit(p_org_id, p_unit_id)
    AND mo.org_id = p_org_id
    AND mo.unit_ids ? p_unit_id
    AND jsonb_array_length(mo.catalog_service_ids) > 0
    AND u.anonymized_at IS NULL
    AND char_length(btrim(coalesce(u.mobile, ''))) > 0
  ORDER BY 2
$$;

-- When the professionals of a published unit are taken in [p_from, p_to]
-- (appointments in any unit that are not cancelled): times only.
CREATE FUNCTION public.public_unit_busy(p_org_id text, p_unit_id text, p_from timestamptz, p_to timestamptz)
RETURNS TABLE (member_operation_id text, start_at timestamptz, end_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.member_operation_id, a.start_at, a.end_at
  FROM public.appointments a
  JOIN public.member_operations mo ON mo.org_id = a.org_id AND mo.id = a.member_operation_id
  WHERE private.is_public_unit(p_org_id, p_unit_id)
    AND a.org_id = p_org_id
    AND mo.unit_ids ? p_unit_id
    AND a.status <> 'cancelled'
    AND a.start_at >= p_from AND a.start_at <= p_to
$$;

-- The agenda blocks of a published unit, without their reason.
CREATE FUNCTION public.public_unit_blocks(p_org_id text, p_unit_id text)
RETURNS TABLE (
  id text, member_operation_id text, kind text, weekday text,
  open text, close text, start_at text, end_at text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT b.id, b.member_operation_id, b.kind,
         b.block ->> 'weekday', b.block ->> 'open', b.block ->> 'close',
         b.block ->> 'startAt', b.block ->> 'endAt'
  FROM public.agenda_blocks b
  WHERE private.is_public_unit(p_org_id, p_unit_id)
    AND b.org_id = p_org_id AND b.unit_id = p_unit_id
$$;

-- The WhatsApp of a published unit (the contact the public page shows).
CREATE FUNCTION public.public_unit_contact(p_org_id text, p_unit_id text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.mobile FROM public.units u
  WHERE private.is_public_unit(p_org_id, p_unit_id) AND u.org_id = p_org_id AND u.id = p_unit_id
$$;

-- Self-booking: the signed-in caller books a published service with a
-- professional of a published unit, in one transaction: the caller becomes a
-- customer of the org when needed, and the appointment takes its snapshots
-- (price, duration and commission resolved for the unit; the unit's
-- cancellation policy) from the database, not from the caller. Overlaps
-- raise appointments_no_double_book (23P01); anything not bookable raises
-- P0002.
CREATE FUNCTION public.self_book_appointment(
  p_org_id text, p_unit_id text, p_service_id text, p_member_operation_id text,
  p_appointment_id text, p_start_at timestamptz, p_attribution jsonb DEFAULT NULL)
RETURNS TABLE (customer_id text, customer_created boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
  WHERE u.org_id = p_org_id AND u.id = p_unit_id AND u.public_visible IS TRUE AND u.archived_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unit not bookable' USING ERRCODE = 'P0002';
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
    created_at, updated_at)
  VALUES (
    p_org_id, p_appointment_id, p_unit_id, pro.member_id, pro.id, cust, item.id,
    caller, pro.user_id, p_start_at, p_start_at + make_interval(mins => duration::int), 'scheduled',
    coalesce((override ->> 'priceCents')::bigint, item.price_cents), duration,
    nullif(CASE WHEN override ? 'commission' THEN override -> 'commission' ELSE item.commission END, 'null'::jsonb),
    policy, '{}'::jsonb, p_attribution,
    to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));

  RETURN QUERY SELECT cust, created;
END
$$;

REVOKE EXECUTE ON FUNCTION public.public_unit_services(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.public_unit_professionals(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.public_unit_busy(text, text, timestamptz, timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.public_unit_blocks(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.public_unit_contact(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.self_book_appointment(text, text, text, text, text, timestamptz, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.public_unit_services(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_unit_professionals(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_unit_busy(text, text, timestamptz, timestamptz) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_unit_blocks(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_unit_contact(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.self_book_appointment(text, text, text, text, text, timestamptz, jsonb) TO authenticated;
