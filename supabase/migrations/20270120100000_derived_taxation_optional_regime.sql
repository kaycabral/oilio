-- The normal regime is optional when turning the derived taxation switch
-- (#568): a Simples/MEI unit never sends it.
DROP FUNCTION public.set_unit_derived_taxation(text, text, boolean, text);

CREATE FUNCTION public.set_unit_derived_taxation(p_org_id text, p_unit_id text,
  p_enabled boolean, p_normal_regime text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_regime text;
BEGIN
  IF NOT public.nfce_can_configure(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF p_normal_regime IS NOT NULL AND p_normal_regime NOT IN ('presumido', 'real') THEN
    RAISE EXCEPTION 'invalid_normal_regime' USING ERRCODE = '22023';
  END IF;
  SELECT fiscal -> 'companyProfile' ->> 'taxRegime' INTO v_regime FROM public.units
  WHERE org_id = p_org_id AND id = p_unit_id;
  IF p_enabled AND coalesce(v_regime, 'other') NOT IN ('mei', 'simples_nacional')
    AND p_normal_regime IS NULL THEN
    RAISE EXCEPTION 'normal_regime_required' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.unit_nfce_settings
  SET derived_taxation = p_enabled, normal_regime = p_normal_regime, updated_at = now()
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'nfce_settings_not_found' USING ERRCODE = 'P0002';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_unit_derived_taxation(text, text, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_unit_derived_taxation(text, text, boolean, text)
  TO authenticated, service_role;
