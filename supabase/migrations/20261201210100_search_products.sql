-- Name search over the shared product base: trigram similarity (pg_trgm), so a
-- partial or misspelled name still finds the product, best match first. The
-- 0.2 threshold is the one the product base used before the Data API move.

CREATE FUNCTION public.search_products(p_query text, p_limit integer)
RETURNS SETOF public.product
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT p.*
  FROM public.product p
  WHERE extensions.similarity(p.name, p_query) >= 0.2
  ORDER BY extensions.similarity(p.name, p_query) DESC, p.name
  LIMIT greatest(p_limit, 0)
$$;

REVOKE EXECUTE ON FUNCTION public.search_products(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_products(text, integer) TO authenticated, service_role;
