ALTER TABLE public.catalog_items DROP CONSTRAINT catalog_items_price_visibility_check;
ALTER TABLE public.catalog_items ADD CONSTRAINT catalog_items_price_visibility_check
  CHECK (price_visibility = ANY (ARRAY['visible'::text, 'on_request'::text, 'starting_at'::text]));
ALTER TABLE public.catalog_items ADD CONSTRAINT catalog_items_starting_price_service_check
  CHECK (price_visibility <> 'starting_at' OR kind = 'service');

DROP FUNCTION public.public_unit_services(text, text);
CREATE FUNCTION public.public_unit_services(p_org_id text, p_unit_id text)
 RETURNS TABLE(id text, name text, category_id text, category_name text, price_cents bigint, starting_price boolean, duration_minutes bigint, required_resources text[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT ci.id, ci.name, ci.category_id,
         (SELECT c.name FROM public.categories c
          WHERE c.org_id = ci.org_id AND c.id = ci.category_id AND c.archived_at IS NULL),
         CASE WHEN ci.price_visibility = 'on_request' THEN NULL
              ELSE ci.price_cents END,
         ci.price_visibility = 'starting_at',
         ci.duration_minutes,
         coalesce(ARRAY(SELECT jsonb_array_elements_text(
                    CASE WHEN jsonb_typeof(ci.required_resources) = 'array' THEN ci.required_resources ELSE '[]'::jsonb END)),
                  '{}')
  FROM public.catalog_items ci
  WHERE private.is_public_unit(p_org_id, p_unit_id)
    AND ci.org_id = p_org_id AND ci.kind = 'service'
    AND ci.active AND ci.public_visible AND ci.archived_at IS NULL
    AND ci.unit_id = p_unit_id
  ORDER BY ci.name
$function$;

REVOKE EXECUTE ON FUNCTION public.public_unit_services(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_unit_services(text, text) TO anon, authenticated;
