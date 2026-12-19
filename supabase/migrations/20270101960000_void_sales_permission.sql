-- Cancelar e desfazer vendas: its own permission, so a role can void a sale
-- without seeing the finances. canViewFinancials keeps granting it, so no
-- existing role changes behaviour; existing roles get the flag off.

CREATE OR REPLACE FUNCTION private.permission_keys() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT ARRAY['canHaveAgenda', 'canManageOwnAgenda', 'canCreateAppointment', 'canCancelAppointment',
               'canManageCustomers', 'canManageOperators', 'canManageCatalog', 'canViewFinancials',
               'canManagePlans', 'canManageSubscriptions', 'canManageBilling', 'canBeBooked',
               'canEarnCommission', 'canCharge', 'canVoidSales']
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
    'canCharge', role IN ('owner', 'manager'),
    'canVoidSales', role IN ('owner', 'manager'))
$$;

UPDATE public.org_roles
SET permissions = permissions || '{"canVoidSales": false}'::jsonb
WHERE NOT permissions ? 'canVoidSales';

UPDATE public.memberships
SET permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object('canVoidSales', role = 'owner')
WHERE NOT coalesce(permissions, '{}'::jsonb) ? 'canVoidSales';

CREATE OR REPLACE FUNCTION private.can_void_sales(org text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT private.can(org, 'canVoidSales') OR private.can(org, 'canViewFinancials')
$$;
REVOKE ALL ON FUNCTION private.can_void_sales(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_void_sales(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.undo_close_order(p_org_id text, p_order_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_member public.memberships;
BEGIN
  v_member := private.membership(p_org_id);
  IF v_member.org_id IS NULL OR NOT private.can_void_sales(p_org_id) THEN
    RAISE EXCEPTION 'not_a_manager' USING ERRCODE = '42501';
  END IF;
  PERFORM private.undo_closed_order(p_org_id, p_order_id, NULL);
END;
$$;
