-- Closed sales and the cash book are written only by the database functions
-- (close_order, cancel_closed_order, void_pos_sale). A member edits a sale
-- directly only while it is open: opens it, changes it or cancels it.

DROP POLICY "cash_movements: write" ON public.cash_movements;
DROP POLICY "cash_movements: update" ON public.cash_movements;
DROP POLICY "cash_movements: delete" ON public.cash_movements;
REVOKE INSERT, UPDATE, DELETE ON public.cash_movements FROM authenticated;

DROP POLICY "orders: delete" ON public.orders;
ALTER POLICY "orders: write" ON public.orders
  WITH CHECK (status = 'open' AND private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "orders: update" ON public.orders
  USING (status = 'open' AND private.is_member(org_id) AND private.can_access_unit(org_id, unit_id))
  WITH CHECK (status IN ('open', 'cancelled') AND private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

REVOKE INSERT, UPDATE, DELETE ON public.orders FROM authenticated;
GRANT INSERT (org_id, id, unit_id, customer_id, appointment_id, status, closed_at, payment_method,
  discount_cents, discount_percent, subtotal_cents, total_cents, items, created_at)
  ON public.orders TO authenticated;
GRANT UPDATE (customer_id, status, discount_cents, discount_percent, subtotal_cents, total_cents,
  items, client_ref, offline_sold_at, share_token, sent_at)
  ON public.orders TO authenticated;
