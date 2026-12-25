-- Items whose barcode is in the product base: the barcode identifies the
-- product and the sale unit comes from the base, so the store (anon or
-- authenticated, straight through the Data API) cannot change gtin14 or
-- measure_unit. The lock trigger only fires for those roles (WHEN on
-- current_user), so service_role and SECURITY DEFINER paths (enrichment,
-- imports) keep writing. On insert the base unit (utrib), when it is one of
-- ours, replaces the one sent.

CREATE FUNCTION private.catalog_item_base_unit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_unit text;
BEGIN
  SELECT u INTO v_unit
  FROM public.products p, lower(btrim(p.utrib)) AS u
  WHERE p.gtin14 = NEW.gtin14
    AND u = ANY (ARRAY['un', 'kg', 'g', 'l', 'ml', 'm', 'm2', 'm3', 'cx', 'pct', 'sc', 'mil']);
  NEW.measure_unit := coalesce(v_unit, NEW.measure_unit);
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION private.catalog_item_base_unit() FROM PUBLIC;

CREATE TRIGGER catalog_items_base_unit
  BEFORE INSERT ON public.catalog_items
  FOR EACH ROW WHEN (NEW.gtin14 IS NOT NULL)
  EXECUTE FUNCTION private.catalog_item_base_unit();

CREATE FUNCTION private.guard_catalog_item_base_locks() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.products p WHERE p.gtin14 IN (OLD.gtin14, NEW.gtin14)) THEN
    RAISE EXCEPTION 'catalog_item_base_locked' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION private.guard_catalog_item_base_locks() FROM PUBLIC;

CREATE TRIGGER catalog_items_base_locks
  BEFORE UPDATE OF gtin14, measure_unit ON public.catalog_items
  FOR EACH ROW
  WHEN (current_user IN ('anon', 'authenticated')
    AND (NEW.gtin14 IS DISTINCT FROM OLD.gtin14 OR NEW.measure_unit IS DISTINCT FROM OLD.measure_unit))
  EXECUTE FUNCTION private.guard_catalog_item_base_locks();
