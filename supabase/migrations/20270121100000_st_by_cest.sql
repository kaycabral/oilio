-- ST follows the item CEST, not the NCM alone (#568, ADR 0026): the official
-- CEST table lists one NCM under several CESTs told apart by the description,
-- and many products under a listed NCM are outside ST. No CEST is normal; a CEST
-- listed for the UF and the NCM on the date is ST; a CEST off that list is
-- normal with a warning on the taxation trail. The TS twin is
-- src/features/fiscal/core/derived-taxation.ts.

CREATE OR REPLACE FUNCTION private.resolve_st(p_uf text, p_ncm text, p_cest text, p_on date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_cest IS NULL THEN
    RETURN jsonb_build_object('kind', 'normal', 'warning', NULL);
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.fiscal_st_rules r
    WHERE r.uf = p_uf AND r.cest = p_cest AND r.segment <> '28'
      AND r.valid_from <= p_on AND (r.valid_to IS NULL OR r.valid_to >= p_on)
      AND EXISTS (SELECT 1 FROM unnest(r.ncm_prefixes) prefix WHERE p_ncm LIKE prefix || '%')
  ) THEN
    RETURN jsonb_build_object('kind', 'st', 'cest', p_cest);
  END IF;
  RETURN jsonb_build_object('kind', 'normal', 'warning', 'cest_not_listed');
END;
$$;

CREATE OR REPLACE FUNCTION private.derive_item_taxation(p_regime text, p_normal_regime text, p_uf text,
  p_internal_rate numeric, p_on date, p_base_ncm text, p_base_cest text, p_base_utrib text,
  p_ncm text, p_cest text, p_fiscal jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_regime text := CASE WHEN p_regime IN ('mei', 'simples_nacional') THEN 'simples'
    ELSE p_normal_regime END;
  v_base_ncm text := nullif(regexp_replace(coalesce(p_base_ncm, ''), '\D', '', 'g'), '');
  v_ncm text;
  v_base_cest text := nullif(regexp_replace(coalesce(p_base_cest, ''), '\D', '', 'g'), '');
  v_cest text;
  v_resolution jsonb;
  v_st boolean;
  v_utrib text := nullif(btrim(coalesce(p_base_utrib, '')), '');
  v_tax_unit jsonb := p_fiscal -> 'taxUnit';
  v_fiscal jsonb;
BEGIN
  IF v_regime IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'normal_regime_required');
  END IF;
  v_ncm := coalesce(v_base_ncm, regexp_replace(coalesce(p_ncm, ''), '\D', '', 'g'));
  IF length(v_ncm) <> 8 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'product_without_ncm');
  END IF;
  v_cest := coalesce(v_base_cest, nullif(regexp_replace(coalesce(p_cest, ''), '\D', '', 'g'), ''));
  v_resolution := private.resolve_st(upper(p_uf), v_ncm, v_cest, p_on);
  v_st := v_resolution ->> 'kind' = 'st';
  IF v_tax_unit IS NOT NULL AND v_utrib IS NOT NULL THEN
    v_tax_unit := jsonb_build_object('unit', v_utrib, 'factor', v_tax_unit -> 'factor');
  END IF;
  v_fiscal := jsonb_build_object(
    'origin', coalesce(p_fiscal ->> 'origin', '0'),
    'cfop', CASE WHEN v_st THEN '5405' ELSE '5102' END,
    'icms', CASE
      WHEN v_regime = 'simples' THEN jsonb_build_object('code', CASE WHEN v_st THEN '500' ELSE '102' END)
      WHEN v_st THEN jsonb_build_object('code', '60')
      ELSE jsonb_build_object('code', '00', 'rate', coalesce(p_internal_rate, 0)) END,
    'pisCofins', CASE v_regime
      WHEN 'simples' THEN jsonb_build_object('cst', '49')
      WHEN 'presumido' THEN jsonb_build_object('cst', '01', 'pisRate', 0.65, 'cofinsRate', 3)
      ELSE jsonb_build_object('cst', '01', 'pisRate', 1.65, 'cofinsRate', 7.6) END,
    'ibsCbs', jsonb_build_object('cst', '000', 'classification', '000001'))
    || CASE WHEN v_tax_unit IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('taxUnit', v_tax_unit) END
    || CASE WHEN p_fiscal ? 'service' THEN jsonb_build_object('service', p_fiscal -> 'service')
      ELSE '{}'::jsonb END;
  RETURN jsonb_build_object('ok', true, 'ncm', v_ncm, 'cest', v_cest, 'st', v_st,
    'warning', v_resolution -> 'warning', 'fiscal', v_fiscal,
    'sources', jsonb_build_object(
      'ncm', CASE WHEN v_base_ncm IS NOT NULL THEN 'base' ELSE 'store' END,
      'cest', CASE WHEN v_cest IS NULL THEN NULL
        WHEN v_base_cest IS NOT NULL THEN 'base' ELSE 'store' END,
      'taxation', 'rule'));
END;
$$;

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
  IF NOT FOUND OR NOT v_settings.derived_taxation THEN
    RETURN p_items;
  END IF;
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

CREATE OR REPLACE FUNCTION private.record_taxation(p_org_id text, p_model text, p_document_id text,
  p_items jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_taxation jsonb;
BEGIN
  SELECT CASE WHEN bool_or(x ? 'taxation') THEN jsonb_build_object(
      'mode', 'derived', 'ruleVersion', '2026-12-26',
      'items', jsonb_agg(jsonb_build_object('index', n - 1, 'ncm', x -> 'ncm', 'cest', x -> 'cest',
        'fiscal', x -> 'fiscal', 'st', x -> 'taxation' -> 'st',
        'warning', x -> 'taxation' -> 'warning', 'sources', x -> 'taxation' -> 'sources') ORDER BY n) FILTER (WHERE x ? 'taxation'))
    END
  INTO v_taxation
  FROM jsonb_array_elements(p_items) WITH ORDINALITY AS t(x, n);
  IF p_model = 'nfe' THEN
    UPDATE public.nfe_documents SET taxation = v_taxation
    WHERE org_id = p_org_id AND id = p_document_id;
  ELSE
    UPDATE public.fiscal_documents SET taxation = v_taxation
    WHERE org_id = p_org_id AND id = p_document_id;
  END IF;
END;
$$;
