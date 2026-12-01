-- A customer's /me pages render their own appointments with the org, unit and
-- service they booked. Customers are not members, so grant exactly those rows:
-- the org they are a customer of, and the unit and catalog item each of their
-- own appointments references. Nothing else of the org becomes visible.

CREATE FUNCTION private.is_customer(org text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.customers c
    WHERE c.org_id = org AND c.user_id = private.current_uid()
  )
$$;

CREATE FUNCTION private.books_unit(org text, unit text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.org_id = org AND a.unit_id = unit AND a.customer_user_id = private.current_uid()
  )
$$;

CREATE FUNCTION private.books_service(org text, service text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.org_id = org AND a.service_id = service AND a.customer_user_id = private.current_uid()
  )
$$;

REVOKE EXECUTE ON FUNCTION private.is_customer(text), private.books_unit(text, text),
  private.books_service(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_customer(text), private.books_unit(text, text),
  private.books_service(text, text) TO authenticated;

CREATE POLICY "orgs: customers read" ON public.orgs FOR SELECT TO authenticated
  USING (private.is_customer(org_id));
CREATE POLICY "units: customer reads booked" ON public.units FOR SELECT TO authenticated
  USING (private.books_unit(org_id, id));
CREATE POLICY "catalog_items: customer reads booked" ON public.catalog_items FOR SELECT TO authenticated
  USING (private.books_service(org_id, id));
