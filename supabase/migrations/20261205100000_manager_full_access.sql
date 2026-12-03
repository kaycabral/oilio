-- Manager does everything the owner does except deleting the account or the
-- company: the role defaults now match the owner's, and existing managers get
-- the management flags without losing their agenda flags.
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
    'canEarnCommission', role = 'member_operator')
$$;

UPDATE public.memberships
SET permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object(
      'canCreateAppointment', true,
      'canCancelAppointment', true,
      'canManageCustomers', true,
      'canManageOperators', true,
      'canManageCatalog', true,
      'canViewFinancials', true,
      'canManagePlans', true,
      'canManageSubscriptions', true,
      'canManageBilling', true)
WHERE role = 'manager';

-- Nobody but the owner touches the owner's membership: the old row must not
-- be the owner's unless the caller is the owner.
DROP POLICY "memberships: updated by operators admins" ON public.memberships;
CREATE POLICY "memberships: updated by operators admins" ON public.memberships FOR UPDATE TO authenticated
  USING (private.can(org_id, 'canManageOperators') AND user_id <> private.current_uid()
         AND (role <> 'owner' OR private.is_owner(org_id)))
  WITH CHECK (private.can(org_id, 'canManageOperators') AND (role <> 'owner' OR private.is_owner(org_id)));
