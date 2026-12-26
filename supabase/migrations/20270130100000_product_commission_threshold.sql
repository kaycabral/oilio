-- Product commission only from a sale value (#174): an optional threshold on a
-- product (commission_min_total_cents). The sale captures it on the order line
-- (commissionMinTotalCents) and close_order accrues the commission only when the
-- line total reaches it; editing the product never retroacts.

ALTER TABLE public.catalog_items
  ADD COLUMN commission_min_total_cents bigint,
  ADD CONSTRAINT catalog_items_commission_min_total_check CHECK (
    commission_min_total_cents IS NULL
    OR (commission_min_total_cents > 0 AND kind = 'product')
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.catalog_items TO service_role;

CREATE OR REPLACE FUNCTION private.order_item_reaches_commission_min(p_item jsonb, p_item_total bigint)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT jsonb_typeof(p_item -> 'commissionMinTotalCents') IS DISTINCT FROM 'number'
    OR p_item_total >= (p_item ->> 'commissionMinTotalCents')::numeric;
$$;
REVOKE ALL ON FUNCTION private.order_item_reaches_commission_min(jsonb, bigint) FROM PUBLIC;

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
        AND private.order_item_reaches_commission_min(i.item, t.item_total)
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
