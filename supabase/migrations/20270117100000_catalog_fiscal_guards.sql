-- Fiscal rules of the catalog enforced by the database, whatever the write
-- path (form, Data API, scanner, import, RPC). The app's pure functions
-- (icmsCodeError, cfopIcmsError, ncmRequiredError) only anticipate them.

CREATE FUNCTION private.is_icms_code(p_code text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(p_code IN ('101', '102', '103', '201', '202', '203', '300', '400', '500', '900',
    '00', '10', '20', '30', '40', '41', '50', '51', '60', '70', '90'), false)
$$;
REVOKE ALL ON FUNCTION private.is_icms_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_icms_code(text) TO anon, authenticated, service_role;

ALTER TABLE public.catalog_items
  ADD CONSTRAINT catalog_items_icms_code_known CHECK (
    fiscal #>> '{icms,code}' IS NULL OR private.is_icms_code(fiscal #>> '{icms,code}')),
  ADD CONSTRAINT catalog_items_cfop_5405_requires_st CHECK (
    fiscal ->> 'cfop' IS DISTINCT FROM '5405' OR private.is_icms_st_code(fiscal #>> '{icms,code}'));

ALTER TABLE public.unit_nfce_settings
  ADD CONSTRAINT unit_nfce_settings_default_cfop_not_st CHECK (default_cfop <> '5405');

CREATE FUNCTION private.guard_catalog_item_ncm() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.kind = 'product' AND NEW.ncm IS NULL AND NEW.archived_at IS NULL
    AND (EXISTS (SELECT 1 FROM public.unit_nfce_settings s WHERE s.org_id = NEW.org_id AND s.enabled)
      OR EXISTS (SELECT 1 FROM public.unit_nfe_settings s WHERE s.org_id = NEW.org_id AND s.enabled))
    AND NOT EXISTS (SELECT 1 FROM public.products p
      WHERE NEW.gtin14 IS NOT NULL AND p.gtin14 = NEW.gtin14 AND p.ncm IS NOT NULL) THEN
    RAISE EXCEPTION 'product_without_ncm' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION private.guard_catalog_item_ncm() FROM PUBLIC;

CREATE TRIGGER catalog_items_require_ncm
  BEFORE INSERT OR UPDATE OF ncm, gtin14 ON public.catalog_items
  FOR EACH ROW EXECUTE FUNCTION private.guard_catalog_item_ncm();
