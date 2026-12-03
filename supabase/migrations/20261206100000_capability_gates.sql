-- Screens and writes follow each permission instead of the coarse manager
-- role: business settings (org profile, units, message templates, funnel
-- reads) need canManageOperators; undoing a closed sale needs
-- canViewFinancials.
ALTER POLICY "orgs: managers edit" ON public.orgs
  USING (private.can(org_id, 'canManageOperators')) WITH CHECK (private.can(org_id, 'canManageOperators'));
ALTER POLICY "units: write" ON public.units WITH CHECK (private.can(org_id, 'canManageOperators'));
ALTER POLICY "units: update" ON public.units
  USING (private.can(org_id, 'canManageOperators')) WITH CHECK (private.can(org_id, 'canManageOperators'));
ALTER POLICY "units: delete" ON public.units USING (private.can(org_id, 'canManageOperators'));
ALTER POLICY "message_templates: write" ON public.message_templates WITH CHECK (private.can(org_id, 'canManageOperators'));
ALTER POLICY "message_templates: update" ON public.message_templates
  USING (private.can(org_id, 'canManageOperators')) WITH CHECK (private.can(org_id, 'canManageOperators'));
ALTER POLICY "message_templates: delete" ON public.message_templates USING (private.can(org_id, 'canManageOperators'));
ALTER POLICY "client_funnel_events: managers read" ON public.client_funnel_events USING (private.can(org_id, 'canManageOperators'));
ALTER POLICY "member_funnel_events: managers read" ON public.member_funnel_events USING (private.can(org_id, 'canManageOperators'));

CREATE OR REPLACE FUNCTION public.undo_close_order(p_org_id text, p_order_id text)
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
  IF v_member.org_id IS NULL OR NOT private.can(p_org_id, 'canViewFinancials') THEN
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
  IF NOT private.can_access_unit(p_org_id, v_order.unit_id) THEN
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

-- The role-normalizing trigger also runs for service-role writes (seeds,
-- tests), which have no access to the private schema.
ALTER FUNCTION private.org_roles_normalize() SECURITY DEFINER;
