-- Caixa: closing a comanda (charging) is its own permission. Existing roles
-- and memberships keep charging (everyone could close before); new orgs get
-- it on for managers only, and each org tunes it in Cargos e permissões.

CREATE OR REPLACE FUNCTION private.permission_keys() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT ARRAY['canHaveAgenda', 'canManageOwnAgenda', 'canCreateAppointment', 'canCancelAppointment',
               'canManageCustomers', 'canManageOperators', 'canManageCatalog', 'canViewFinancials',
               'canManagePlans', 'canManageSubscriptions', 'canManageBilling', 'canBeBooked',
               'canEarnCommission', 'canCharge']
$$;

CREATE OR REPLACE FUNCTION private.default_permissions(role text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'canHaveAgenda', role = 'member_operator',
    'canManageOwnAgenda', role = 'member_operator',
    'canCreateAppointment', true,
    'canCancelAppointment', true,
    'canManageCustomers', role IN ('owner', 'manager', 'receptionist'),
    'canManageOperators', role IN ('owner', 'manager'),
    'canManageCatalog', role IN ('owner', 'manager'),
    'canViewFinancials', role IN ('owner', 'manager'),
    'canManagePlans', role IN ('owner', 'manager'),
    'canManageSubscriptions', role IN ('owner', 'manager'),
    'canManageBilling', role IN ('owner', 'manager'),
    'canBeBooked', role = 'member_operator',
    'canEarnCommission', role = 'member_operator',
    'canCharge', role IN ('owner', 'manager'))
$$;

UPDATE public.org_roles
SET permissions = permissions || '{"canCharge": true}'::jsonb
WHERE NOT permissions ? 'canCharge';

UPDATE public.memberships
SET permissions = coalesce(permissions, '{}'::jsonb) || '{"canCharge": true}'::jsonb
WHERE NOT coalesce(permissions, '{}'::jsonb) ? 'canCharge';

CREATE OR REPLACE FUNCTION public.close_order(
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
  IF NOT private.can_access_unit(p_org_id, v_order.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'charge_not_allowed' USING ERRCODE = '42501';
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
