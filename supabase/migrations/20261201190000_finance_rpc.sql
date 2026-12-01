-- Atomic order close / undo (replaces the event-sourced close and undo sagas).
--
-- Both functions are SECURITY DEFINER: closing an order is an action of any
-- active member who may operate the order, but it touches tables that RLS
-- reserves to other permissions (commissions -> canViewFinancials,
-- subscriptions -> canManageSubscriptions, catalog stock -> canManageCatalog).
-- To stay safe as definer they authorize the caller themselves (membership,
-- unit scope, ownership of the order) and derive every amount from the stored
-- order row; the caller only chooses the payment method, the subscription to
-- consume, whether commissions accrue (plan capability) and member names.

CREATE FUNCTION private.iso_now() RETURNS text
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

CREATE FUNCTION private.order_item_is_sale(item jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(item ->> 'coverage', 'sale') = 'sale'
$$;

REVOKE EXECUTE ON FUNCTION private.iso_now() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION private.order_item_is_sale(jsonb) FROM PUBLIC;

-- close_order: closes an open order and, in the same transaction, consumes
-- the subscription balance, decrements product stock, accrues commissions,
-- records the sale cash movement and completes the linked appointment.
-- Commissions accrue only on plans with the `commissions` capability (pro,
-- advanced), checked here: the caller's flag cannot enable them on free.
-- Returns the number of commissions created.
CREATE FUNCTION public.close_order(
  p_org_id text,
  p_order_id text,
  p_accrue_commissions boolean,
  p_member_names jsonb DEFAULT '{}'::jsonb,
  p_payment_method text DEFAULT NULL,
  p_subscription_id text DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
  IF v_member.rls_unit_scope IS NOT NULL AND v_member.rls_unit_scope <> v_order.unit_id THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;

  v_front_desk := v_member.role IN ('owner', 'manager')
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
  IF v_has_sale AND p_payment_method IS NULL THEN
    RAISE EXCEPTION 'payment_method_required' USING ERRCODE = 'P0001';
  END IF;
  v_payment := CASE WHEN v_has_sale THEN p_payment_method END;
  v_total := greatest(0, v_subtotal - v_order.discount_cents);

  IF p_subscription_id IS NOT NULL AND v_covered > 0 THEN
    SELECT * INTO v_sub FROM public.subscriptions
    WHERE org_id = p_org_id AND id = p_subscription_id
      AND customer_id = v_order.customer_id AND status = 'active'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'subscription_not_active' USING ERRCODE = 'P0001';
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
  SET stock = greatest(0, c.stock - d.quantity), updated_at = v_now
  FROM (
    SELECT i.item ->> 'refId' AS ref_id, round(sum((i.item ->> 'quantity')::numeric))::bigint AS quantity
    FROM jsonb_array_elements(v_order.items) AS i(item)
    WHERE i.item ->> 'kind' = 'product'
    GROUP BY 1
  ) d
  WHERE c.org_id = p_org_id AND c.id = d.ref_id AND c.kind = 'product';

  IF p_accrue_commissions AND v_payment IS NOT NULL
     AND coalesce((SELECT b.tier FROM public.org_billing b WHERE b.org_id = p_org_id), 'free')
         IN ('pro', 'advanced') THEN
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
        i.item -> 'commission' ->> 'kind' AS rule_kind,
        (i.item -> 'commission' ->> 'value')::bigint AS rule_value,
        CASE WHEN i.item -> 'commission' ->> 'kind' = 'percentage'
          THEN round(t.item_total * (i.item -> 'commission' ->> 'value')::numeric / 100)::bigint
          ELSE (i.item -> 'commission' ->> 'value')::bigint
        END AS amount,
        i.ord
      FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ord)
      CROSS JOIN LATERAL (
        SELECT round((i.item ->> 'quantity')::numeric * (i.item ->> 'unitPriceCents')::numeric)::bigint AS item_total
      ) t
      WHERE private.order_item_is_sale(i.item)
        AND jsonb_typeof(i.item -> 'commission') = 'object'
    ) a
    WHERE a.amount > 0
    ORDER BY a.ord;
    GET DIAGNOSTICS v_commissions = ROW_COUNT;
  END IF;

  IF v_payment IS NOT NULL AND v_total > 0 THEN
    INSERT INTO public.cash_movements (
      org_id, id, unit_id, kind, direction, amount_cents, payment_method, order_id,
      expense_category_id, description, recorded_by_uid, created_at)
    VALUES (p_org_id, gen_random_uuid()::text, v_order.unit_id, 'sale', 'in', v_total,
      v_payment, p_order_id, NULL, NULL, v_uid, v_now);
  END IF;

  IF v_order.appointment_id IS NOT NULL THEN
    UPDATE public.appointments
    SET status = 'completed', updated_at = private.iso_now()
    WHERE org_id = p_org_id AND id = v_order.appointment_id;
  END IF;

  UPDATE public.orders
  SET status = 'closed', closed_at = v_now, subtotal_cents = v_subtotal, total_cents = v_total,
      payment_method = v_payment, updated_at = v_now
  WHERE org_id = p_org_id AND id = p_order_id;

  RETURN v_commissions;
END;
$$;

-- undo_close_order: within 5 minutes of the close and while no commission of
-- the order was paid, reopens a closed order: restores subscription balance
-- and stock, records a sale_reversal for the sale, deletes the commissions
-- and puts the linked appointment back to scheduled. Managers only.
CREATE FUNCTION public.undo_close_order(p_org_id text, p_order_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := private.current_uid();
  v_member public.memberships;
  v_order public.orders;
  v_sale public.cash_movements;
  v_covered numeric;
  v_now timestamptz := now();
BEGIN
  v_member := private.membership(p_org_id);
  IF v_member.org_id IS NULL OR v_member.role NOT IN ('owner', 'manager') THEN
    RAISE EXCEPTION 'not_a_manager' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.orders
  WHERE org_id = p_org_id AND id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_order.status <> 'closed' THEN
    RAISE EXCEPTION 'order_not_closed' USING ERRCODE = 'P0001';
  END IF;
  IF v_member.rls_unit_scope IS NOT NULL AND v_member.rls_unit_scope <> v_order.unit_id THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF v_order.closed_at IS NULL OR v_now - v_order.closed_at > interval '5 minutes' THEN
    RAISE EXCEPTION 'undo_window_expired' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.commissions
    WHERE org_id = p_org_id AND order_id = p_order_id AND liquidation_status = 'pago'
  ) THEN
    RAISE EXCEPTION 'commission_already_paid' USING ERRCODE = 'P0001';
  END IF;

  SELECT coalesce(sum((i.item ->> 'quantity')::numeric) FILTER (WHERE NOT private.order_item_is_sale(i.item)), 0)
  INTO v_covered
  FROM jsonb_array_elements(v_order.items) AS i(item);

  IF v_covered > 0 AND v_order.customer_id IS NOT NULL THEN
    UPDATE public.subscriptions
    SET current_period = jsonb_set(current_period, '{consumed}',
          to_jsonb(coalesce((current_period ->> 'consumed')::numeric, 0) - v_covered)),
        updated_at = v_now
    WHERE id = (
      SELECT s.id FROM public.subscriptions s
      WHERE s.org_id = p_org_id AND s.customer_id = v_order.customer_id AND s.status = 'active'
      ORDER BY s.created_at, s.id LIMIT 1
    ) AND org_id = p_org_id;
  END IF;

  UPDATE public.catalog_items c
  SET stock = c.stock + d.quantity, updated_at = v_now
  FROM (
    SELECT i.item ->> 'refId' AS ref_id, round(sum((i.item ->> 'quantity')::numeric))::bigint AS quantity
    FROM jsonb_array_elements(v_order.items) AS i(item)
    WHERE i.item ->> 'kind' = 'product'
    GROUP BY 1
  ) d
  WHERE c.org_id = p_org_id AND c.id = d.ref_id AND c.kind = 'product';

  SELECT * INTO v_sale FROM public.cash_movements
  WHERE org_id = p_org_id AND order_id = p_order_id AND kind = 'sale'
  ORDER BY created_at DESC, id DESC LIMIT 1;
  IF FOUND THEN
    INSERT INTO public.cash_movements (
      org_id, id, unit_id, kind, direction, amount_cents, payment_method, order_id,
      expense_category_id, description, recorded_by_uid, created_at)
    VALUES (p_org_id, gen_random_uuid()::text, v_sale.unit_id, 'sale_reversal', 'out',
      v_sale.amount_cents, v_sale.payment_method, p_order_id, NULL,
      'Estorno — fechamento desfeito', v_uid, v_now);
  END IF;

  DELETE FROM public.commissions WHERE org_id = p_org_id AND order_id = p_order_id;

  IF v_order.appointment_id IS NOT NULL THEN
    UPDATE public.appointments
    SET status = 'scheduled', updated_at = private.iso_now()
    WHERE org_id = p_org_id AND id = v_order.appointment_id;
  END IF;

  UPDATE public.orders
  SET status = 'open', closed_at = NULL, payment_method = NULL, updated_at = v_now
  WHERE org_id = p_org_id AND id = p_order_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.close_order(text, text, boolean, jsonb, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.undo_close_order(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_order(text, text, boolean, jsonb, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.undo_close_order(text, text) TO authenticated;

-- supersede_fixed_cost: closes the current period of a fixed cost at
-- p_effective_from and opens the next one with the new amount, atomically.
-- SECURITY INVOKER: the caller's RLS (canViewFinancials) applies.
CREATE FUNCTION public.supersede_fixed_cost(
  p_org_id text,
  p_fixed_cost_id text,
  p_next_id text,
  p_amount_cents bigint,
  p_effective_from timestamptz
) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_current public.fixed_costs;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_current FROM public.fixed_costs
  WHERE org_id = p_org_id AND id = p_fixed_cost_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'fixed_cost_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_current.effective_to IS NOT NULL THEN
    RAISE EXCEPTION 'fixed_cost_not_current' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.fixed_costs SET effective_to = p_effective_from, updated_at = v_now
  WHERE org_id = p_org_id AND id = p_fixed_cost_id;

  INSERT INTO public.fixed_costs (
    org_id, id, unit_id, series_id, name, category, amount_cents,
    effective_from, effective_to, archived_at, created_at, updated_at)
  VALUES (p_org_id, p_next_id, v_current.unit_id, v_current.series_id, v_current.name,
    v_current.category, p_amount_cents, p_effective_from, NULL, NULL, v_now, v_now);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.supersede_fixed_cost(text, text, text, bigint, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.supersede_fixed_cost(text, text, text, bigint, timestamptz) TO authenticated;
