-- my_appointments: what a customer's "Meus agendamentos" page shows, and
-- nothing more. Customers are not members, so RLS keeps orgs, units, catalog
-- and member operations closed to them (those rows carry the business's
-- contact and tax data). This definer function returns, for the caller's own
-- appointments only, the public labels the page needs: org slug, unit name,
-- slug, timezone and agenda (booking rules, already public on the booking
-- page), service name/category/active flag (to re-validate a reschedule),
-- professional display name, and the closed order's items
-- and discount for the price label.
CREATE FUNCTION public.my_appointments()
RETURNS TABLE (
  appointment_id text,
  org_id text,
  org_slug text,
  unit_id text,
  unit_slug text,
  unit_name text,
  unit_timezone text,
  unit_agenda jsonb,
  service_name text,
  service_category_id text,
  service_active boolean,
  professional_name text,
  order_items jsonb,
  order_discount_cents bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.id, a.org_id, o.slug, a.unit_id, u.slug, u.name, u.timezone, u.agenda,
         c.name, c.category_id, coalesce(c.active AND c.archived_at IS NULL, false),
         pu.display_name, ord.items, ord.discount_cents
  FROM public.appointments a
  JOIN public.orgs o ON o.org_id = a.org_id
  LEFT JOIN public.units u ON u.org_id = a.org_id AND u.id = a.unit_id
  LEFT JOIN public.catalog_items c ON c.org_id = a.org_id AND c.id = a.service_id
  LEFT JOIN public.member_operations mo ON mo.org_id = a.org_id AND mo.id = a.member_operation_id
  LEFT JOIN public.users pu ON pu.uid = mo.user_id
  LEFT JOIN LATERAL (
    SELECT x.items, x.discount_cents FROM public.orders x
    WHERE x.org_id = a.org_id AND x.appointment_id = a.id AND x.status = 'closed'
    ORDER BY x.closed_at DESC LIMIT 1
  ) ord ON true
  WHERE a.customer_user_id = private.current_uid()
$$;

REVOKE EXECUTE ON FUNCTION public.my_appointments() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_appointments() TO authenticated;
