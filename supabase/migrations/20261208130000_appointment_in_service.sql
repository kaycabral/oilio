-- Attended is no longer the same as paid. Appointments gain 'in_service'
-- (the customer is in the chair; it occupies the slot like 'scheduled'), and
-- undoing a comanda's payment no longer rewinds the appointment: the customer
-- was still attended. Customers may only cancel their own appointment while it
-- is still scheduled.

ALTER TABLE public.appointments DROP CONSTRAINT appointments_status_check;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_status_check
  CHECK (status = ANY (ARRAY['scheduled'::text, 'in_service'::text, 'completed'::text, 'cancelled'::text, 'no_show'::text]));

ALTER TABLE public.appointments DROP CONSTRAINT appointments_no_double_book;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_no_double_book
  EXCLUDE USING gist (org_id WITH =, member_operation_id WITH =, tstzrange(start_at, end_at, '[)'::text) WITH &&)
  WHERE (status = ANY (ARRAY['scheduled'::text, 'in_service'::text]));

DROP POLICY "appointments: customer cancels own" ON public.appointments;
CREATE POLICY "appointments: customer cancels own" ON public.appointments FOR UPDATE TO authenticated
  USING (customer_user_id = private.current_uid() AND status = 'scheduled')
  WITH CHECK (customer_user_id = private.current_uid() AND status IN ('scheduled', 'cancelled'));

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


  UPDATE public.orders
  SET status = 'open', closed_at = NULL, payment_method = NULL, updated_at = v_now
  WHERE org_id = p_org_id AND id = p_order_id;
END;
$$;
