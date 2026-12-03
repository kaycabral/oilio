-- Removing a member from the team now unlinks their services (offboard-member).
-- Members removed before that still appear as service executors: unlink them.

DELETE FROM public.member_operation_services s
USING public.member_operations mo, public.memberships m
WHERE s.org_id = mo.org_id
  AND s.member_operation_id = mo.id
  AND m.org_id = mo.org_id
  AND m.user_id = mo.user_id
  AND m.status = 'revoked';

UPDATE public.member_operations mo
SET catalog_service_ids = '[]'::jsonb, updated_at = now()
FROM public.memberships m
WHERE m.org_id = mo.org_id
  AND m.user_id = mo.user_id
  AND m.status = 'revoked'
  AND mo.catalog_service_ids <> '[]'::jsonb;
