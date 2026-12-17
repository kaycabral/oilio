-- Commission per professional within a service (#158): an optional rule for one
-- professional on one service, ahead of the service's own commission at close.
-- Without a rule the close is unchanged; closed sales keep the commission rows
-- they already have.
CREATE TABLE public.member_service_commissions (
  org_id text NOT NULL,
  member_operation_id text NOT NULL,
  service_id text NOT NULL,
  commission jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', now()),
  CONSTRAINT member_service_commissions_pkey PRIMARY KEY (org_id, member_operation_id, service_id),
  CONSTRAINT member_service_commissions_org_id_fk FOREIGN KEY (org_id)
    REFERENCES public.orgs(org_id) ON DELETE CASCADE,
  CONSTRAINT member_service_commissions_member_operation_fk FOREIGN KEY (org_id, member_operation_id)
    REFERENCES public.member_operations(org_id, id) ON DELETE CASCADE,
  CONSTRAINT member_service_commissions_service_fk FOREIGN KEY (org_id, service_id)
    REFERENCES public.catalog_items(org_id, id) ON DELETE CASCADE,
  CONSTRAINT member_service_commissions_rule_check CHECK (
    jsonb_typeof(commission) = 'object'
    AND commission ->> 'kind' IN ('percentage', 'fixed')
    AND jsonb_typeof(commission -> 'value') = 'number'
    AND (commission ->> 'value')::numeric >= 0
    AND (commission ->> 'value')::numeric = trunc((commission ->> 'value')::numeric)
    AND (commission ->> 'kind' <> 'percentage' OR (commission ->> 'value')::numeric <= 100)
  )
);

CREATE INDEX member_service_commissions_org_id_service_id_idx
  ON public.member_service_commissions (org_id, service_id);

CREATE TRIGGER touch_updated_at BEFORE INSERT OR UPDATE ON public.member_service_commissions
  FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

ALTER TABLE public.member_service_commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_service_commissions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_service_commissions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.member_service_commissions TO authenticated;
CREATE POLICY "member_service_commissions: managers read" ON public.member_service_commissions
  FOR SELECT TO authenticated
  USING (private.can(org_id, 'canManageOperators') OR private.can(org_id, 'canCharge'));

CREATE FUNCTION public.set_member_service_commissions(p_org_id text, p_member_operation_id text, p_commissions jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.member_operations
    WHERE org_id = p_org_id AND id = p_member_operation_id
  ) THEN
    RAISE EXCEPTION 'member_operation_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF jsonb_typeof(coalesce(p_commissions, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'invalid_commissions' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce(p_commissions, '[]'::jsonb)) AS e(entry)
    LEFT JOIN public.catalog_items c
      ON c.org_id = p_org_id AND c.id = e.entry ->> 'serviceId' AND c.kind = 'service'
    WHERE c.id IS NULL
  ) THEN
    RAISE EXCEPTION 'service_not_found' USING ERRCODE = 'P0002';
  END IF;

  DELETE FROM public.member_service_commissions
  WHERE org_id = p_org_id AND member_operation_id = p_member_operation_id;

  INSERT INTO public.member_service_commissions (org_id, member_operation_id, service_id, commission)
  SELECT DISTINCT ON (e.entry ->> 'serviceId')
    p_org_id, p_member_operation_id, e.entry ->> 'serviceId', e.entry -> 'commission'
  FROM jsonb_array_elements(coalesce(p_commissions, '[]'::jsonb)) AS e(entry);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_member_service_commissions(text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_service_commissions(text, text, jsonb) TO authenticated;

CREATE FUNCTION private.member_service_commission(p_org_id text, p_user_id text, p_item jsonb)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(
    (SELECT s.commission
     FROM public.member_service_commissions s
     JOIN public.member_operations m
       ON m.org_id = s.org_id AND m.id = s.member_operation_id
     WHERE s.org_id = p_org_id
       AND m.user_id = p_user_id
       AND s.service_id = p_item ->> 'refId'
       AND p_item ->> 'kind' = 'service'
     LIMIT 1),
    CASE WHEN jsonb_typeof(p_item -> 'commission') = 'object' THEN p_item -> 'commission' END
  );
$$;

REVOKE EXECUTE ON FUNCTION private.member_service_commission(text, text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.close_order(p_org_id text, p_order_id text, p_accrue_commissions boolean, p_member_names jsonb DEFAULT '{}'::jsonb, p_payment_method text DEFAULT NULL::text, p_subscription_id text DEFAULT NULL::text)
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
    VALUES (p_org_id, gen_random_uuid()::text, v_order.unit_id, 'sale', 'in', v_total,
      v_payment, p_order_id, NULL, NULL, v_uid, v_now);
  END IF;

  IF v_order.appointment_id IS NOT NULL THEN
    UPDATE public.appointments
    SET status = 'completed', updated_at = now()
    WHERE org_id = p_org_id AND id = v_order.appointment_id;
  END IF;

  UPDATE public.orders
  SET status = 'closed', closed_at = v_now, subtotal_cents = v_subtotal, total_cents = v_total,
      payment_method = v_payment, updated_at = v_now,
      covered_subscription_id = CASE WHEN v_covered > 0 THEN v_sub.id END
  WHERE org_id = p_org_id AND id = p_order_id;

  RETURN v_commissions;
END;
$function$
;
