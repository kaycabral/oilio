-- An item taxed by ICMS-ST (CSOSN 201/202/203/500, CST 10/30/60/70) must carry
-- its CEST: SEFAZ rejects it (806) otherwise. The rule lives in the domain
-- (icmsStCestError) and here, so no write path can store the gap. A unit
-- default cannot be ST either: the default applies to items without their own
-- code, and each ST item needs its own CEST.

CREATE FUNCTION private.is_icms_st_code(p_code text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(p_code IN ('201', '202', '203', '500', '10', '30', '60', '70'), false)
$$;
REVOKE ALL ON FUNCTION private.is_icms_st_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_icms_st_code(text) TO anon, authenticated, service_role;

ALTER TABLE public.catalog_items
  ADD CONSTRAINT catalog_items_st_requires_cest CHECK (
    NOT private.is_icms_st_code(fiscal #>> '{icms,code}') OR coalesce(cest, '') ~ '^[0-9]{7}$');

ALTER TABLE public.unit_nfce_settings
  DROP CONSTRAINT unit_nfce_settings_csosn_check,
  ADD CONSTRAINT unit_nfce_settings_csosn_check
    CHECK (default_csosn IN ('101', '102', '103', '300', '400', '900')),
  DROP CONSTRAINT unit_nfce_settings_icms_cst_check,
  ADD CONSTRAINT unit_nfce_settings_icms_cst_check
    CHECK (default_icms_cst IN ('00', '20', '40', '41', '50', '90'));

CREATE OR REPLACE FUNCTION public.apply_catalog_icms(p_org_id text, p_changes jsonb)
RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_change jsonb;
  v_updated integer := 0;
BEGIN
  IF NOT private.can(p_org_id, 'canManageCatalog') THEN
    RAISE EXCEPTION 'not allowed to manage the catalog' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_changes) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'changes must be an array' USING ERRCODE = '22023';
  END IF;
  FOR v_change IN SELECT value FROM jsonb_array_elements(p_changes) LOOP
    IF coalesce(v_change ->> 'cfop', '') !~ '^[0-9]{4}$'
      OR coalesce(v_change ->> 'csosn', '') !~ '^[0-9]{3}$'
      OR coalesce(v_change ->> 'cest', '0000000') !~ '^[0-9]{7}$' THEN
      RAISE EXCEPTION 'invalid cfop, csosn or cest' USING ERRCODE = '22023';
    END IF;
    IF private.is_icms_st_code(v_change ->> 'csosn') AND v_change ->> 'cest' IS NULL THEN
      RAISE EXCEPTION 'an ICMS-ST item needs its CEST' USING ERRCODE = '22023';
    END IF;
    UPDATE public.catalog_items
    SET fiscal = coalesce(fiscal, '{}'::jsonb)
        || jsonb_build_object(
          'cfop', v_change ->> 'cfop',
          'origin', coalesce(fiscal ->> 'origin', '0'),
          'icms', coalesce(fiscal -> 'icms', '{}'::jsonb)
            || jsonb_build_object('code', v_change ->> 'csosn')),
      cest = v_change ->> 'cest',
      updated_at = now()
    WHERE org_id = p_org_id
      AND id = v_change ->> 'id'
      AND kind = 'product'
      AND fiscal IS NOT DISTINCT FROM nullif(v_change -> 'expectedFiscal', 'null'::jsonb)
      AND cest IS NOT DISTINCT FROM (v_change ->> 'expectedCest');
    IF FOUND THEN
      v_updated := v_updated + 1;
    END IF;
  END LOOP;
  RETURN v_updated;
END
$$;

-- "Fix one, fix all": copies a product's new classification (NCM, CFOP, ICMS
-- code, CEST) to every other live product of the org that still has the same
-- previous NCM and codes, in one transaction. Runs as the caller (RLS applies).
CREATE FUNCTION public.apply_catalog_classification(p_org_id text, p_from jsonb, p_to jsonb,
  p_except_id text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_updated integer;
BEGIN
  IF NOT private.can(p_org_id, 'canManageCatalog') THEN
    RAISE EXCEPTION 'not allowed to manage the catalog' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_from) IS DISTINCT FROM 'object' OR jsonb_typeof(p_to) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'from and to must be objects' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_from ->> 'ncm', '') !~ '^[0-9]{8}$'
    OR coalesce(p_to ->> 'ncm', '') !~ '^[0-9]{8}$'
    OR coalesce(p_to ->> 'cfop', '0000') !~ '^[0-9]{4}$'
    OR coalesce(p_to ->> 'icmsCode', '00') !~ '^[0-9]{2,3}$'
    OR coalesce(p_to ->> 'cest', '0000000') !~ '^[0-9]{7}$' THEN
    RAISE EXCEPTION 'invalid ncm, cfop, icms code or cest' USING ERRCODE = '22023';
  END IF;
  IF private.is_icms_st_code(p_to ->> 'icmsCode') AND p_to ->> 'cest' IS NULL THEN
    RAISE EXCEPTION 'an ICMS-ST item needs its CEST' USING ERRCODE = '22023';
  END IF;
  UPDATE public.catalog_items
  SET ncm = p_to ->> 'ncm',
    cest = p_to ->> 'cest',
    fiscal = nullif(jsonb_strip_nulls(coalesce(fiscal, '{}'::jsonb)
      || jsonb_build_object(
        'cfop', p_to ->> 'cfop',
        'icms', nullif(jsonb_strip_nulls(coalesce(fiscal -> 'icms', '{}'::jsonb)
          || jsonb_build_object('code', p_to ->> 'icmsCode')), '{}'::jsonb))), '{}'::jsonb),
    updated_at = now()
  WHERE org_id = p_org_id
    AND kind = 'product'
    AND archived_at IS NULL
    AND id IS DISTINCT FROM p_except_id
    AND ncm = p_from ->> 'ncm'
    AND fiscal ->> 'cfop' IS NOT DISTINCT FROM p_from ->> 'cfop'
    AND fiscal #>> '{icms,code}' IS NOT DISTINCT FROM p_from ->> 'icmsCode'
    AND cest IS NOT DISTINCT FROM p_from ->> 'cest';
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END
$$;
REVOKE EXECUTE ON FUNCTION public.apply_catalog_classification(text, jsonb, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_catalog_classification(text, jsonb, jsonb, text) TO authenticated, service_role;
