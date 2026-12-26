-- Derived taxation is the only path (#568, ADR 0026): proven against the
-- SEFAZ-AM homologation, every unit now derives CFOP, CST/CSOSN, ICMS and
-- PIS/COFINS/IBS/CBS at issue time. The per-unit switch and its RPC go away;
-- outside the Simples the unit still tells its normal regime once, through
-- set_unit_normal_regime, and issuing without it fails with
-- normal_regime_required.

CREATE OR REPLACE FUNCTION private.apply_derived_taxation(p_org_id text, p_unit public.units, p_items jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_settings public.unit_nfce_settings;
  v_uf text := upper(p_unit.address ->> 'state');
  v_rate numeric;
  v_on date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_result jsonb := '[]'::jsonb;
  v_item jsonb;
  v_product public.products;
  v_derived jsonb;
BEGIN
  SELECT * INTO v_settings FROM public.unit_nfce_settings
  WHERE org_id = p_org_id AND unit_id = p_unit.id;
  SELECT coalesce(o.internal_rate, s.internal_rate) INTO v_rate
  FROM public.difal_state_rates s
  LEFT JOIN public.org_difal_rates o ON o.org_id = p_org_id AND o.state = s.state
  WHERE s.state = v_uf;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF v_item ->> 'kind' <> 'product' THEN
      v_result := v_result || jsonb_build_array(v_item);
      CONTINUE;
    END IF;
    v_product := NULL;
    IF v_item ->> 'gtin14' IS NOT NULL THEN
      SELECT * INTO v_product FROM public.products WHERE gtin14 = v_item ->> 'gtin14';
    END IF;
    v_derived := private.derive_item_taxation(p_unit.fiscal -> 'companyProfile' ->> 'taxRegime',
      v_settings.normal_regime, v_uf, v_rate, v_on, v_product.ncm, v_product.cest,
      v_product.utrib, v_item -> 'catalogFiscal' ->> 'ncm', v_item -> 'catalogFiscal' ->> 'cest',
      v_item -> 'fiscal');
    IF NOT (v_derived ->> 'ok')::boolean THEN
      RAISE EXCEPTION '%', v_derived ->> 'error' USING ERRCODE = 'P0001',
        DETAIL = left(v_item ->> 'name', 120);
    END IF;
    v_result := v_result || jsonb_build_array(v_item - 'catalogFiscal' || jsonb_build_object(
      'ncm', v_derived ->> 'ncm', 'cest', v_derived ->> 'cest', 'fiscal', v_derived -> 'fiscal',
      'taxation', jsonb_build_object('st', v_derived -> 'st', 'warning', v_derived -> 'warning',
        'sources', v_derived -> 'sources')));
  END LOOP;
  RETURN v_result;
END;
$$;

ALTER TABLE public.unit_nfce_settings DROP COLUMN derived_taxation;

DROP FUNCTION public.set_unit_derived_taxation(text, text, boolean, text);

CREATE FUNCTION public.set_unit_normal_regime(p_org_id text, p_unit_id text, p_normal_regime text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.nfce_can_configure(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF p_normal_regime IS NULL OR p_normal_regime NOT IN ('presumido', 'real') THEN
    RAISE EXCEPTION 'invalid_normal_regime' USING ERRCODE = '22023';
  END IF;
  UPDATE public.unit_nfce_settings
  SET normal_regime = p_normal_regime, updated_at = now()
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'nfce_settings_not_found' USING ERRCODE = 'P0002';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_unit_normal_regime(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_unit_normal_regime(text, text, text)
  TO authenticated, service_role;
