-- The shared product base is written only by the service role (enrichment) or
-- by SECURITY DEFINER functions. A signed-in user, of any org or a customer,
-- only reads it: a direct write would rename a product every org sees (#242).

DROP POLICY "products: signed-in contribute" ON public.products;
DROP POLICY "products: signed-in update" ON public.products;

REVOKE INSERT, UPDATE, DELETE ON public.products FROM authenticated, anon;
