
-- Commissions are created and removed only by the database functions
-- (close_order, undo_closed_order, erase_owned_org). A member who manages the
-- finances only settles a pending one; its amount and its owner never change.

DROP POLICY "commissions: write" ON public.commissions;
DROP POLICY "commissions: delete" ON public.commissions;
ALTER POLICY "commissions: update" ON public.commissions
  USING (liquidation_status = 'pendente' AND private.can(org_id, 'canViewFinancials'))
  WITH CHECK (liquidation_status = 'pago' AND private.can(org_id, 'canViewFinancials'));

REVOKE INSERT, UPDATE, DELETE ON public.commissions FROM authenticated;
GRANT UPDATE (liquidation_status, paid_at, payment_proof) ON public.commissions TO authenticated;
