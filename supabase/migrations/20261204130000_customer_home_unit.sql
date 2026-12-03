-- Customers belong to the org, but each unit lists its own: the customers whose
-- home unit it is or who have activity there (appointment, order, subscription).
-- A customer with neither a home unit nor activity is listed in every unit.

ALTER TABLE public.customers ADD COLUMN home_unit_id text;

ALTER TABLE ONLY public.customers
  ADD CONSTRAINT customers_home_unit_fk FOREIGN KEY (org_id, home_unit_id)
  REFERENCES public.units(org_id, id) ON DELETE SET NULL (home_unit_id);

CREATE INDEX customers_org_id_home_unit_id_idx ON public.customers USING btree (org_id, home_unit_id);

WITH activity AS (
  SELECT org_id, customer_id, unit_id, created_at::timestamptz AS at FROM public.appointments
  UNION ALL
  SELECT org_id, customer_id, unit_id, created_at FROM public.orders WHERE customer_id IS NOT NULL
  UNION ALL
  SELECT org_id, customer_id, unit_id, created_at FROM public.subscriptions
),
first_unit AS (
  SELECT DISTINCT ON (org_id, customer_id) org_id, customer_id, unit_id
  FROM activity
  ORDER BY org_id, customer_id, at
)
UPDATE public.customers c
SET home_unit_id = f.unit_id
FROM first_unit f
WHERE c.org_id = f.org_id AND c.id = f.customer_id AND c.home_unit_id IS NULL;

UPDATE public.customers c
SET home_unit_id = u.id
FROM public.units u
WHERE c.home_unit_id IS NULL
  AND u.org_id = c.org_id
  AND (SELECT count(*) FROM public.units x WHERE x.org_id = c.org_id) = 1;

CREATE FUNCTION public.customer_ids_in_unit(p_org_id text, p_unit_id text) RETURNS SETOF text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT c.id
  FROM public.customers c
  WHERE c.org_id = p_org_id
    AND (
      c.home_unit_id = p_unit_id
      OR EXISTS (SELECT 1 FROM public.appointments a
                 WHERE a.org_id = c.org_id AND a.customer_id = c.id AND a.unit_id = p_unit_id)
      OR EXISTS (SELECT 1 FROM public.orders o
                 WHERE o.org_id = c.org_id AND o.customer_id = c.id AND o.unit_id = p_unit_id)
      OR EXISTS (SELECT 1 FROM public.subscriptions s
                 WHERE s.org_id = c.org_id AND s.customer_id = c.id AND s.unit_id = p_unit_id)
      OR (
        c.home_unit_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.org_id = c.org_id AND a.customer_id = c.id)
        AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.org_id = c.org_id AND o.customer_id = c.id)
        AND NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.org_id = c.org_id AND s.customer_id = c.id)
      )
    )
$$;

REVOKE EXECUTE ON FUNCTION public.customer_ids_in_unit(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_ids_in_unit(text, text) TO authenticated, service_role;
