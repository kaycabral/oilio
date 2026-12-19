CREATE OR REPLACE FUNCTION public.undo_close_order(p_org_id text, p_order_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_member public.memberships;
BEGIN
  v_member := private.membership(p_org_id);
  IF v_member.org_id IS NULL OR NOT private.can(p_org_id, 'canViewFinancials') THEN
    RAISE EXCEPTION 'not_a_manager' USING ERRCODE = '42501';
  END IF;
  PERFORM private.undo_closed_order(p_org_id, p_order_id, NULL);
END;
$$;
