-- Plan scope in the database (#431). The plan's covered items/categories and
-- time window were only checked by the app, so the Data API could consume a
-- plan out of scope. The SQL helpers below mirror the app's pure rules
-- (isItemCoveredBySubscription, mergeAllowedTimeScopes,
-- isInstantWithinTimeScope) and guard close_order (every covered item must be
-- in the subscription's plan) and self_book_appointment (service category and
-- time window of the caller's active/past_due plans, in the unit timezone).
-- Only new consumption is checked: undoing a close does not go through here.

CREATE FUNCTION private.plan_covers_item(p_plan jsonb, p_item_id text, p_category_id text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT
    (coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(p_plan -> 'includedItemIds') = 'array' THEN p_plan -> 'includedItemIds' END), 0) = 0
     AND coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(p_plan -> 'includedCategoryIds') = 'array' THEN p_plan -> 'includedCategoryIds' END), 0) = 0)
    OR (jsonb_typeof(p_plan -> 'includedItemIds') = 'array' AND p_plan -> 'includedItemIds' ? p_item_id)
    OR (p_category_id IS NOT NULL AND jsonb_typeof(p_plan -> 'includedCategoryIds') = 'array'
        AND p_plan -> 'includedCategoryIds' ? p_category_id);
$$;

CREATE FUNCTION private.merge_time_scopes(a jsonb, b jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
  v_out jsonb := '{}'::jsonb;
  v_days jsonb;
BEGIN
  IF a IS NULL OR jsonb_typeof(a) <> 'object' THEN
    RETURN CASE WHEN jsonb_typeof(b) = 'object' THEN b END;
  END IF;
  IF b IS NULL OR jsonb_typeof(b) <> 'object' THEN
    RETURN a;
  END IF;
  IF jsonb_typeof(a -> 'daysOfWeek') = 'array' AND jsonb_typeof(b -> 'daysOfWeek') = 'array' THEN
    SELECT coalesce(jsonb_agg(d ORDER BY d), '[]'::jsonb) INTO v_days
    FROM (SELECT DISTINCT x::int AS d
          FROM jsonb_array_elements_text(a -> 'daysOfWeek' || b -> 'daysOfWeek') AS x) s;
    IF jsonb_array_length(v_days) BETWEEN 1 AND 6 THEN
      v_out := v_out || jsonb_build_object('daysOfWeek', v_days);
    END IF;
  END IF;
  IF jsonb_typeof(a -> 'hourRange') = 'object' AND jsonb_typeof(b -> 'hourRange') = 'object' THEN
    v_out := v_out || jsonb_build_object('hourRange', jsonb_build_object(
      'start', CASE WHEN private.hhmm_minutes(a #>> '{hourRange,start}') <= private.hhmm_minutes(b #>> '{hourRange,start}')
                    THEN a #>> '{hourRange,start}' ELSE b #>> '{hourRange,start}' END,
      'end', CASE WHEN private.hhmm_minutes(a #>> '{hourRange,end}') >= private.hhmm_minutes(b #>> '{hourRange,end}')
                  THEN a #>> '{hourRange,end}' ELSE b #>> '{hourRange,end}' END));
  END IF;
  IF jsonb_typeof(a -> 'advanceBookingDays') = 'number' AND jsonb_typeof(b -> 'advanceBookingDays') = 'number' THEN
    v_out := v_out || jsonb_build_object('advanceBookingDays',
      greatest((a ->> 'advanceBookingDays')::numeric, (b ->> 'advanceBookingDays')::numeric));
  END IF;
  RETURN CASE WHEN v_out = '{}'::jsonb THEN NULL ELSE v_out END;
END;
$$;

CREATE FUNCTION private.time_scope_allows(p_scope jsonb, p_at timestamptz, p_tz text)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE
  v_local timestamp := p_at AT TIME ZONE p_tz;
  v_minutes int := extract(hour FROM v_local)::int * 60 + extract(minute FROM v_local)::int;
  v_start int;
  v_end int;
  v_days numeric;
BEGIN
  IF p_scope IS NULL OR jsonb_typeof(p_scope) <> 'object' THEN
    RETURN true;
  END IF;
  IF jsonb_typeof(p_scope -> 'daysOfWeek') = 'array' AND jsonb_array_length(p_scope -> 'daysOfWeek') > 0
     AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(p_scope -> 'daysOfWeek') AS d(day)
       WHERE jsonb_typeof(d.day) = 'number' AND (d.day #>> '{}')::numeric = extract(dow FROM v_local))
  THEN
    RETURN false;
  END IF;
  IF jsonb_typeof(p_scope -> 'hourRange') = 'object' THEN
    v_start := private.hhmm_minutes(p_scope #>> '{hourRange,start}');
    v_end := private.hhmm_minutes(p_scope #>> '{hourRange,end}');
    IF v_start IS NULL OR v_end IS NULL OR v_end <= v_start
       OR v_minutes < v_start OR v_minutes >= v_end THEN
      RETURN false;
    END IF;
  END IF;
  IF jsonb_typeof(p_scope -> 'advanceBookingDays') = 'number' THEN
    v_days := (p_scope ->> 'advanceBookingDays')::numeric;
    IF v_days > 0 AND v_local::date - (now() AT TIME ZONE p_tz)::date > v_days THEN
      RETURN false;
    END IF;
  END IF;
  RETURN true;
END;
$$;

CREATE FUNCTION private.customer_plan_scope_violation(
  p_org_id text, p_user_id text, p_category_id text, p_at timestamptz, p_tz text)
RETURNS text LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE
  v_plan jsonb;
  v_any boolean := false;
  v_categories_restricted boolean := true;
  v_categories jsonb := '[]'::jsonb;
  v_scope jsonb;
BEGIN
  FOR v_plan IN
    SELECT s.plan FROM public.subscriptions s
    WHERE s.org_id = p_org_id AND s.customer_user_id = p_user_id
      AND s.status IN ('active', 'past_due')
    ORDER BY s.id
  LOOP
    IF jsonb_typeof(v_plan -> 'includedCategoryIds') = 'array'
       AND jsonb_array_length(v_plan -> 'includedCategoryIds') > 0 THEN
      v_categories := v_categories || (v_plan -> 'includedCategoryIds');
    ELSE
      v_categories_restricted := false;
    END IF;
    v_scope := CASE WHEN v_any THEN private.merge_time_scopes(v_scope, v_plan -> 'allowedTimeScope')
                    WHEN jsonb_typeof(v_plan -> 'allowedTimeScope') = 'object' THEN v_plan -> 'allowedTimeScope' END;
    v_any := true;
  END LOOP;

  IF NOT v_any THEN
    RETURN NULL;
  END IF;
  IF v_categories_restricted AND (p_category_id IS NULL OR NOT v_categories ? p_category_id) THEN
    RETURN 'plan_category_out_of_scope';
  END IF;
  IF NOT private.time_scope_allows(v_scope, p_at, p_tz) THEN
    RETURN 'plan_time_out_of_scope';
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.close_order(p_org_id text, p_order_id text, p_accrue_commissions boolean,
  p_member_names jsonb DEFAULT '{}'::jsonb, p_payment_method text DEFAULT NULL::text,
  p_subscription_id text DEFAULT NULL::text, p_payments jsonb DEFAULT NULL::jsonb,
  p_cash_received_cents bigint DEFAULT NULL::bigint, p_invoice_note text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid text := private.current_uid();
  v_member public.memberships;
  v_order public.orders;
  v_sub public.subscriptions;
  v_front_desk boolean;
  v_has_sale boolean;
  v_covered numeric;
  v_subtotal bigint;
  v_total bigint;
  v_payment text;
  v_remaining numeric;
  v_now timestamptz := now();
  v_commissions integer := 0;
  v_payments jsonb;
  v_paid bigint;
  v_cash bigint;
  v_note text := nullif(btrim(coalesce(p_invoice_note, '')), '');
BEGIN
  v_member := private.membership(p_org_id);
  IF v_member.org_id IS NULL THEN
    RAISE EXCEPTION 'not_a_member' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.orders
  WHERE org_id = p_org_id AND id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_order.status <> 'open' THEN
    RAISE EXCEPTION 'order_not_open' USING ERRCODE = 'P0001';
  END IF;
  IF NOT private.can_access_unit(p_org_id, v_order.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'charge_not_allowed' USING ERRCODE = '42501';
  END IF;

  v_front_desk := private.is_owner(p_org_id) OR private.role_kind(v_member.permissions) = 'manager'
    OR coalesce((v_member.permissions ->> 'canManageCustomers')::boolean, false);
  IF NOT v_front_desk AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_order.items) AS i(item)
    WHERE i.item ->> 'attributedUserId' IS DISTINCT FROM v_uid
  ) THEN
    RAISE EXCEPTION 'order_not_owned' USING ERRCODE = '42501';
  END IF;

  SELECT
    coalesce(bool_or(private.order_item_is_sale(i.item)), false),
    coalesce(sum((i.item ->> 'quantity')::numeric) FILTER (WHERE NOT private.order_item_is_sale(i.item)), 0),
    coalesce(round(sum((i.item ->> 'quantity')::numeric * (i.item ->> 'unitPriceCents')::numeric)
      FILTER (WHERE private.order_item_is_sale(i.item))), 0)::bigint
  INTO v_has_sale, v_covered, v_subtotal
  FROM jsonb_array_elements(v_order.items) AS i(item);

  IF NOT v_has_sale AND v_covered = 0 THEN
    RAISE EXCEPTION 'order_without_items' USING ERRCODE = 'P0001';
  END IF;
  IF v_has_sale AND p_payment_method IS NULL
     AND coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(p_payments) = 'array' THEN p_payments END), 0) = 0 THEN
    RAISE EXCEPTION 'payment_method_required' USING ERRCODE = 'P0001';
  END IF;
  v_total := greatest(0, v_subtotal - v_order.discount_cents);

  IF v_has_sale THEN
    IF coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(p_payments) = 'array' THEN p_payments END), 0) > 0 THEN
      IF jsonb_array_length(p_payments) > 10 OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_payments) AS p(payment)
        WHERE jsonb_typeof(p.payment) <> 'object'
          OR coalesce(p.payment ->> 'method', '') NOT IN ('cash', 'credit_card', 'debit_card', 'pix')
          OR jsonb_typeof(p.payment -> 'amountCents') <> 'number'
          OR (p.payment ->> 'amountCents')::numeric <= 0
          OR (p.payment ->> 'amountCents')::numeric <> trunc((p.payment ->> 'amountCents')::numeric)
      ) THEN
        RAISE EXCEPTION 'invalid_payments' USING ERRCODE = '22023';
      END IF;
      SELECT jsonb_agg(jsonb_build_object('method', g.method, 'amountCents', g.amount) ORDER BY g.first)
      INTO v_payments
      FROM (
        SELECT p.payment ->> 'method' AS method,
          sum((p.payment ->> 'amountCents')::bigint) AS amount, min(p.ord) AS first
        FROM jsonb_array_elements(p_payments) WITH ORDINALITY AS p(payment, ord)
        GROUP BY 1
      ) g;
    ELSE
      v_payments := jsonb_build_array(jsonb_build_object('method', p_payment_method, 'amountCents', v_total));
      IF p_payment_method NOT IN ('cash', 'credit_card', 'debit_card', 'pix') THEN
        RAISE EXCEPTION 'invalid_payments' USING ERRCODE = '22023';
      END IF;
    END IF;
    SELECT sum((p.payment ->> 'amountCents')::bigint) INTO v_paid
    FROM jsonb_array_elements(v_payments) AS p(payment);
    IF v_paid <> v_total AND NOT (v_total = 0 AND jsonb_array_length(v_payments) = 1) THEN
      RAISE EXCEPTION 'payments_do_not_match_total' USING ERRCODE = 'P0001';
    END IF;
    IF v_total = 0 THEN
      v_payments := jsonb_set(v_payments, '{0,amountCents}', '0'::jsonb);
    END IF;
    v_payment := v_payments -> 0 ->> 'method';
    SELECT sum((p.payment ->> 'amountCents')::bigint) INTO v_cash
    FROM jsonb_array_elements(v_payments) AS p(payment)
    WHERE p.payment ->> 'method' = 'cash';
    IF p_cash_received_cents IS NOT NULL AND (v_cash IS NULL OR p_cash_received_cents < v_cash) THEN
      RAISE EXCEPTION 'cash_received_too_low' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF length(v_note) > 500 THEN
    RAISE EXCEPTION 'invoice_note_too_long' USING ERRCODE = '22001';
  END IF;

  IF p_subscription_id IS NOT NULL AND v_covered > 0 THEN
    SELECT * INTO v_sub FROM public.subscriptions
    WHERE org_id = p_org_id AND id = p_subscription_id
      AND customer_id = v_order.customer_id AND status = 'active'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'subscription_not_active' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_order.items) AS i(item)
      LEFT JOIN public.catalog_items c ON c.org_id = p_org_id AND c.id = i.item ->> 'refId'
      WHERE NOT private.order_item_is_sale(i.item)
        AND (c.id IS NULL OR NOT private.plan_covers_item(v_sub.plan, c.id, c.category_id))
    ) THEN
      RAISE EXCEPTION 'subscription_item_not_covered' USING ERRCODE = 'P0001';
    END IF;
    IF v_sub.plan -> 'usageLimit' ->> 'kind' = 'count' THEN
      v_remaining := (v_sub.plan -> 'usageLimit' ->> 'quantity')::numeric
        - coalesce((v_sub.current_period ->> 'consumed')::numeric, 0);
      IF v_remaining < v_covered THEN
        RAISE EXCEPTION 'subscription_balance_insufficient' USING ERRCODE = 'P0001';
      END IF;
    END IF;
    UPDATE public.subscriptions
    SET current_period = jsonb_set(current_period, '{consumed}',
          to_jsonb(coalesce((current_period ->> 'consumed')::numeric, 0) + v_covered)),
        updated_at = v_now
    WHERE org_id = p_org_id AND id = v_sub.id;
  END IF;

  UPDATE public.catalog_items c
  SET unit_stock = jsonb_set(c.unit_stock, ARRAY[v_order.unit_id],
        to_jsonb(coalesce((c.unit_stock ->> v_order.unit_id)::numeric, 0) - d.quantity)),
      updated_at = v_now
  FROM (
    SELECT i.item ->> 'refId' AS ref_id, sum((i.item ->> 'quantity')::numeric) AS quantity
    FROM jsonb_array_elements(v_order.items) AS i(item)
    WHERE i.item ->> 'kind' = 'product'
    GROUP BY 1
  ) d
  WHERE c.org_id = p_org_id AND c.id = d.ref_id AND c.kind = 'product';

  IF p_accrue_commissions AND v_payment IS NOT NULL
     AND coalesce((SELECT b.tier FROM public.org_billing b WHERE b.org_id = p_org_id), 'free')
         IN ('pro', 'max') THEN
    INSERT INTO public.commissions (
      org_id, id, order_id, order_item_id, attributed_user_id, attributed_member_name,
      item_kind, item_name, item_total_cents, commission_kind, commission_value,
      amount_cents, liquidation_status, created_at)
    SELECT p_org_id, gen_random_uuid()::text, p_order_id, a.item_id, a.attributed_user_id,
      coalesce(p_member_names ->> a.attributed_user_id, ''),
      a.kind, a.name, a.item_total, a.rule_kind, a.rule_value, a.amount, 'pendente', v_now
    FROM (
      SELECT
        i.item ->> 'id' AS item_id,
        i.item ->> 'attributedUserId' AS attributed_user_id,
        i.item ->> 'kind' AS kind,
        i.item ->> 'name' AS name,
        t.item_total,
        r.rule ->> 'kind' AS rule_kind,
        (r.rule ->> 'value')::bigint AS rule_value,
        CASE WHEN r.rule ->> 'kind' = 'percentage'
          THEN round(t.item_total * (r.rule ->> 'value')::numeric / 100)::bigint
          ELSE (r.rule ->> 'value')::bigint
        END AS amount,
        i.ord
      FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ord)
      CROSS JOIN LATERAL (
        SELECT round((i.item ->> 'quantity')::numeric * (i.item ->> 'unitPriceCents')::numeric)::bigint AS item_total
      ) t
      CROSS JOIN LATERAL (
        SELECT private.member_service_commission(p_org_id, i.item ->> 'attributedUserId', i.item) AS rule
      ) r
      WHERE private.order_item_is_sale(i.item)
        AND r.rule IS NOT NULL
    ) a
    WHERE a.amount > 0
    ORDER BY a.ord;
    GET DIAGNOSTICS v_commissions = ROW_COUNT;
  END IF;

  IF v_payment IS NOT NULL AND v_total > 0 THEN
    INSERT INTO public.cash_movements (
      org_id, id, unit_id, kind, direction, amount_cents, payment_method, order_id,
      expense_category_id, description, recorded_by_uid, created_at)
    SELECT p_org_id, gen_random_uuid()::text, v_order.unit_id, 'sale', 'in',
      (p.payment ->> 'amountCents')::bigint, p.payment ->> 'method', p_order_id, NULL, NULL,
      v_uid, v_now
    FROM jsonb_array_elements(v_payments) WITH ORDINALITY AS p(payment, ord)
    ORDER BY p.ord;
  END IF;

  IF v_order.appointment_id IS NOT NULL THEN
    UPDATE public.appointments
    SET status = 'completed', updated_at = now()
    WHERE org_id = p_org_id AND id = v_order.appointment_id;
  END IF;

  UPDATE public.orders
  SET status = 'closed', closed_at = v_now, subtotal_cents = v_subtotal, total_cents = v_total,
      payment_method = v_payment, payments = v_payments,
      cash_received_cents = CASE WHEN v_cash IS NOT NULL THEN p_cash_received_cents END,
      invoice_note = v_note, updated_at = v_now,
      covered_subscription_id = CASE WHEN v_covered > 0 THEN v_sub.id END
  WHERE org_id = p_org_id AND id = p_order_id;

  RETURN v_commissions;
END;
$function$
;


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
  violation text;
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

  violation := private.customer_plan_scope_violation(p_org_id, caller, item.category_id, p_start_at, unit_row.timezone);
  IF violation IS NOT NULL THEN
    RAISE EXCEPTION '%', violation USING ERRCODE = 'P0001';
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

REVOKE ALL ON FUNCTION private.plan_covers_item(jsonb, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.merge_time_scopes(jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.time_scope_allows(jsonb, timestamptz, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.customer_plan_scope_violation(text, text, text, timestamptz, text) FROM PUBLIC;
