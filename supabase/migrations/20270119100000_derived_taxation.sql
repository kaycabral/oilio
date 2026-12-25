-- Derived taxation (#568, ADR 0026): per-unit switch, off by default. Off keeps
-- the stored catalog taxation; on derives CFOP, CST/CSOSN, ICMS and
-- PIS/COFINS/IBS/CBS at issue time from the regime, the UF and the ST list,
-- with NCM/CEST/tax unit from the product base when the GTIN is known there.
-- The TS twin is src/features/fiscal/core/derived-taxation.ts.

ALTER TABLE public.unit_nfce_settings
  ADD COLUMN derived_taxation boolean NOT NULL DEFAULT false,
  ADD COLUMN normal_regime text,
  ADD CONSTRAINT unit_nfce_settings_normal_regime CHECK (normal_regime IN ('presumido', 'real'));
GRANT SELECT (derived_taxation, normal_regime) ON public.unit_nfce_settings TO authenticated;

ALTER TABLE public.fiscal_documents ADD COLUMN taxation jsonb;
ALTER TABLE public.nfe_documents ADD COLUMN taxation jsonb;

CREATE FUNCTION private.resolve_st(p_uf text, p_ncm text, p_cest text, p_on date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_count integer;
  v_cest_listed boolean;
  v_context text[];
BEGIN
  SELECT count(*), coalesce(bool_or(r.cest = p_cest), false),
      coalesce(array_agg(DISTINCT r.cest ORDER BY r.cest) FILTER (
        WHERE r.segment = ANY (ARRAY['05', '08', '09', '10', '12', '16', '24'])), '{}')
    INTO v_count, v_cest_listed, v_context
  FROM public.fiscal_st_rules r
  WHERE r.uf = p_uf AND r.valid_from <= p_on AND (r.valid_to IS NULL OR r.valid_to >= p_on)
    AND r.segment <> '28'
    AND EXISTS (SELECT 1 FROM unnest(r.ncm_prefixes) prefix WHERE p_ncm LIKE prefix || '%');
  IF v_count = 0 THEN
    RETURN jsonb_build_object('kind', 'normal');
  END IF;
  IF p_cest IS NOT NULL AND v_cest_listed THEN
    RETURN jsonb_build_object('kind', 'st', 'cest', p_cest);
  END IF;
  IF cardinality(v_context) = 1 THEN
    RETURN jsonb_build_object('kind', 'st', 'cest', v_context[1]);
  END IF;
  IF cardinality(v_context) = 0 THEN
    RETURN jsonb_build_object('kind', 'normal');
  END IF;
  RETURN jsonb_build_object('kind', 'ambiguous', 'candidates', to_jsonb(v_context));
END;
$$;

CREATE FUNCTION private.derive_item_taxation(p_regime text, p_normal_regime text, p_uf text,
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
  v_own_cest text;
  v_resolution jsonb;
  v_st boolean;
  v_cest text;
  v_utrib text := nullif(btrim(coalesce(p_base_utrib, '')), '');
  v_tax_unit jsonb := p_fiscal -> 'taxUnit';
  v_fiscal jsonb;
BEGIN
  IF v_regime IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'normal_regime_required', 'candidates', '[]'::jsonb);
  END IF;
  v_ncm := coalesce(v_base_ncm, regexp_replace(coalesce(p_ncm, ''), '\D', '', 'g'));
  IF length(v_ncm) <> 8 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'product_without_ncm', 'candidates', '[]'::jsonb);
  END IF;
  v_own_cest := coalesce(v_base_cest, nullif(regexp_replace(coalesce(p_cest, ''), '\D', '', 'g'), ''));
  v_resolution := private.resolve_st(upper(p_uf), v_ncm, v_own_cest, p_on);
  IF v_resolution ->> 'kind' = 'ambiguous' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'item_cest_required',
      'candidates', v_resolution -> 'candidates');
  END IF;
  v_st := v_resolution ->> 'kind' = 'st';
  v_cest := CASE WHEN v_st THEN v_resolution ->> 'cest' ELSE v_own_cest END;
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
    'fiscal', v_fiscal,
    'sources', jsonb_build_object(
      'ncm', CASE WHEN v_base_ncm IS NOT NULL THEN 'base' ELSE 'store' END,
      'cest', CASE WHEN v_cest IS NULL THEN NULL
        WHEN v_cest IS DISTINCT FROM v_own_cest THEN 'rule'
        WHEN v_base_cest IS NOT NULL THEN 'base' ELSE 'store' END,
      'taxation', 'rule'));
END;
$$;

CREATE FUNCTION private.apply_derived_taxation(p_org_id text, p_unit public.units, p_items jsonb)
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
      'taxation', jsonb_build_object('st', v_derived -> 'st', 'sources', v_derived -> 'sources')));
  END LOOP;
  RETURN v_result;
END;
$$;

CREATE FUNCTION private.record_taxation(p_org_id text, p_model text, p_document_id text,
  p_items jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_taxation jsonb;
BEGIN
  SELECT CASE WHEN bool_or(x ? 'taxation') THEN jsonb_build_object(
      'mode', 'derived', 'ruleVersion', '2026-12-25',
      'items', jsonb_agg(jsonb_build_object('index', n - 1, 'ncm', x -> 'ncm', 'cest', x -> 'cest',
        'fiscal', x -> 'fiscal', 'st', x -> 'taxation' -> 'st',
        'sources', x -> 'taxation' -> 'sources') ORDER BY n) FILTER (WHERE x ? 'taxation'))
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

REVOKE ALL ON FUNCTION private.resolve_st(text, text, text, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.derive_item_taxation(text, text, text, numeric, date, text, text,
  text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.apply_derived_taxation(text, public.units, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.record_taxation(text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;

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

CREATE OR REPLACE FUNCTION public.nfce_reserve(p_org_id text, p_order_id text, p_buyer_tax_id text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_order public.orders;
  v_unit public.units;
  v_settings public.unit_nfce_settings;
  v_document public.fiscal_documents;
  v_buyer text := nullif(regexp_replace(coalesce(p_buyer_tax_id, ''), '\D', '', 'g'), '');
  v_items jsonb;
  v_buyer_name text;
BEGIN
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.orders
  WHERE org_id = p_org_id AND id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.can_access_unit(p_org_id, v_order.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF v_order.status <> 'closed' THEN
    RAISE EXCEPTION 'order_not_closed' USING ERRCODE = 'P0001';
  END IF;
  IF NOT private.unit_runs_paid(p_org_id, v_order.unit_id)
    OR private.unit_is_paused(p_org_id, v_order.unit_id) THEN
    RAISE EXCEPTION 'plan_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_settings FROM public.unit_nfce_settings
  WHERE org_id = p_org_id AND unit_id = v_order.unit_id FOR UPDATE;
  IF NOT FOUND OR NOT v_settings.enabled THEN
    RAISE EXCEPTION 'nfce_not_enabled' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_unit FROM public.units WHERE org_id = p_org_id AND id = v_order.unit_id;
  IF v_unit.fiscal_kind <> 'company' THEN
    RAISE EXCEPTION 'unit_not_company' USING ERRCODE = 'P0001';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'kind', i.item ->> 'kind',
      'refId', i.item ->> 'refId',
      'name', i.item ->> 'name',
      'quantity', (i.item ->> 'quantity')::numeric,
      'measureUnit', i.item ->> 'measureUnit',
      'unitPriceCents', (i.item ->> 'unitPriceCents')::bigint,
      'sku', ci.sku,
      'code', ci.code,
      'gtin14', ci.gtin14,
      'ncm', coalesce(ci.ncm, p.ncm),
      'cest', coalesce(ci.cest, p.cest),
      'catalogFiscal', jsonb_build_object('ncm', ci.ncm, 'cest', ci.cest),
      'fiscal', ci.fiscal) ORDER BY i.ordinality), '[]'::jsonb)
  INTO v_items
  FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ordinality)
  LEFT JOIN public.catalog_items ci ON ci.org_id = p_org_id AND ci.id = i.item ->> 'refId'
  LEFT JOIN public.products p ON p.gtin14 = ci.gtin14;
  v_items := private.apply_derived_taxation(p_org_id, v_unit, v_items);

  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) x WHERE x ->> 'kind' = 'product') THEN
    RAISE EXCEPTION 'no_products' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) x
    WHERE x ->> 'kind' = 'product' AND x ->> 'ncm' IS NULL) THEN
    RAISE EXCEPTION 'product_without_ncm' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_document FROM public.fiscal_documents
  WHERE org_id = p_org_id AND order_id = p_order_id
    AND status IN ('pending', 'authorized', 'contingency');
  IF FOUND AND v_document.status IN ('authorized', 'contingency') THEN
    RAISE EXCEPTION 'already_issued' USING ERRCODE = '23505';
  END IF;

  IF FOUND AND v_document.access_key IS NULL
    AND v_document.buyer_tax_id IS DISTINCT FROM v_buyer THEN
    UPDATE public.fiscal_documents SET buyer_tax_id = v_buyer, updated_at = now()
    WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
  END IF;

  IF NOT FOUND THEN
    SELECT * INTO v_document FROM public.fiscal_documents
    WHERE org_id = p_org_id AND order_id = p_order_id AND status = 'rejected'
      AND environment = v_settings.environment AND number_burned_at IS NULL
    ORDER BY created_at DESC LIMIT 1;
    IF FOUND THEN
      UPDATE public.fiscal_documents SET status = 'pending', buyer_tax_id = v_buyer,
        access_key = NULL, xml = NULL, updated_at = now()
      WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
    ELSE
      INSERT INTO public.fiscal_documents (org_id, unit_id, order_id, environment, series, number,
        buyer_tax_id, created_by)
      VALUES (p_org_id, v_order.unit_id, p_order_id, v_settings.environment, v_settings.series,
        v_settings.next_number, v_buyer, private.current_uid())
      RETURNING * INTO v_document;
      UPDATE public.unit_nfce_settings SET next_number = next_number + 1, updated_at = now()
      WHERE org_id = p_org_id AND unit_id = v_order.unit_id;
    END IF;
  END IF;

  IF v_document.buyer_tax_id IS NOT NULL AND v_order.customer_id IS NOT NULL THEN
    SELECT nullif(left(btrim(u.display_name), 60), '') INTO v_buyer_name
    FROM public.customers c JOIN public.users u ON u.uid = c.user_id
    WHERE c.org_id = p_org_id AND c.id = v_order.customer_id
      AND u.tax_identity ->> 'taxId' = v_document.buyer_tax_id;
  END IF;

  PERFORM private.record_taxation(p_org_id, 'nfce', v_document.id, v_items);
  v_items := (SELECT coalesce(jsonb_agg(x - 'catalogFiscal' - 'taxation' ORDER BY n), '[]'::jsonb)
    FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(x, n));
  RETURN jsonb_build_object(
    'documentId', v_document.id,
    'pendingAccessKey', v_document.access_key,
    'environment', v_document.environment,
    'series', v_document.series,
    'number', v_document.number,
    'buyerTaxId', v_document.buyer_tax_id,
    'buyerName', v_buyer_name,
    'unit', jsonb_build_object(
      'id', v_unit.id,
      'name', v_unit.name,
      'address', v_unit.address,
      'fiscal', v_unit.fiscal,
      'taxIdentity', v_unit.tax_identity),
    'settings', jsonb_build_object(
      'stateRegistration', v_settings.state_registration,
      'cityIbgeCode', v_settings.city_ibge_code,
      'cscId', v_settings.csc_id,
      'defaultCfop', v_settings.default_cfop,
      'defaultCsosn', v_settings.default_csosn,
      'defaultPisCofinsCst', v_settings.default_pis_cofins_cst,
      'defaultIcmsCst', v_settings.default_icms_cst,
      'defaultIcmsRate', v_settings.default_icms_rate,
      'defaultPisRate', v_settings.default_pis_rate,
      'defaultCofinsRate', v_settings.default_cofins_rate,
      'defaultIbsCbsCst', v_settings.default_ibs_cbs_cst,
      'defaultIbsCbsClassification', v_settings.default_ibs_cbs_classification,
      'simplesIbsCbs', v_settings.simples_ibs_cbs,
      'buyerIdThresholdCents', v_settings.buyer_id_threshold_cents,
      'offlineContingency', v_settings.offline_contingency),
    'order', jsonb_build_object(
      'id', v_order.id,
      'closedAt', v_order.closed_at,
      'paymentMethod', v_order.payment_method,
      'payments', v_order.payments,
      'cashReceivedCents', v_order.cash_received_cents,
      'invoiceNote', v_order.invoice_note,
      'discountCents', v_order.discount_cents,
      'subtotalCents', v_order.subtotal_cents,
      'items', v_items));
END;
$$;

CREATE OR REPLACE FUNCTION public.nfe_reserve(p_org_id text, p_order_id text,
  p_returns_document_id text, p_return_items jsonb DEFAULT NULL, p_customer_id text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_order public.orders;
  v_unit public.units;
  v_settings public.unit_nfce_settings;
  v_nfe public.unit_nfe_settings;
  v_customer_id text;
  v_returned public.nfe_documents;
  v_document public.nfe_documents;
  v_purpose text := CASE WHEN p_returns_document_id IS NULL THEN 'sale' ELSE 'return' END;
  v_snapshot jsonb;
  v_items jsonb;
  v_lines jsonb;
  v_difal jsonb;
BEGIN
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.orders
  WHERE org_id = p_org_id AND id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.can_access_unit(p_org_id, v_order.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF v_order.status <> 'closed' THEN
    RAISE EXCEPTION 'order_not_closed' USING ERRCODE = 'P0001';
  END IF;
  IF NOT private.unit_runs_paid(p_org_id, v_order.unit_id)
    OR private.unit_is_paused(p_org_id, v_order.unit_id) THEN
    RAISE EXCEPTION 'plan_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_nfe FROM public.unit_nfe_settings
  WHERE org_id = p_org_id AND unit_id = v_order.unit_id FOR UPDATE;
  IF NOT FOUND OR NOT v_nfe.enabled THEN
    RAISE EXCEPTION 'nfe_not_enabled' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_settings FROM public.unit_nfce_settings
  WHERE org_id = p_org_id AND unit_id = v_order.unit_id;
  IF NOT FOUND OR v_settings.certificate_secret_id IS NULL THEN
    RAISE EXCEPTION 'certificate_missing' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_unit FROM public.units WHERE org_id = p_org_id AND id = v_order.unit_id;
  IF v_unit.fiscal_kind <> 'company' THEN
    RAISE EXCEPTION 'unit_not_company' USING ERRCODE = 'P0001';
  END IF;

  IF p_returns_document_id IS NOT NULL THEN
    SELECT * INTO v_returned FROM public.nfe_documents
    WHERE org_id = p_org_id AND id = p_returns_document_id AND order_id = p_order_id FOR UPDATE;
    IF NOT FOUND OR v_returned.status <> 'authorized' OR v_returned.purpose <> 'sale' THEN
      RAISE EXCEPTION 'document_not_authorized' USING ERRCODE = 'P0001';
    END IF;
    v_snapshot := v_returned.recipient;
    v_customer_id := v_returned.customer_id;
  ELSIF p_customer_id IS NOT NULL THEN
    v_snapshot := private.customer_recipient(p_org_id, p_customer_id);
    v_customer_id := p_customer_id;
  ELSE
    RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT jsonb_build_object('internalRate', coalesce(o.internal_rate, s.internal_rate),
      'fcpRate', coalesce(o.fcp_rate, s.fcp_rate))
  INTO v_difal
  FROM public.difal_state_rates s
  LEFT JOIN public.org_difal_rates o ON o.org_id = p_org_id AND o.state = s.state
  WHERE s.state = v_snapshot ->> 'state';

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'kind', i.item ->> 'kind',
      'refId', i.item ->> 'refId',
      'name', i.item ->> 'name',
      'quantity', (i.item ->> 'quantity')::numeric,
      'measureUnit', i.item ->> 'measureUnit',
      'unitPriceCents', (i.item ->> 'unitPriceCents')::bigint,
      'sku', ci.sku,
      'code', ci.code,
      'gtin14', ci.gtin14,
      'ncm', coalesce(ci.ncm, p.ncm),
      'cest', coalesce(ci.cest, p.cest),
      'catalogFiscal', jsonb_build_object('ncm', ci.ncm, 'cest', ci.cest),
      'fiscal', ci.fiscal,
      'index', (i.ordinality - 1)::int) ORDER BY i.ordinality), '[]'::jsonb)
  INTO v_items
  FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ordinality)
  LEFT JOIN public.catalog_items ci ON ci.org_id = p_org_id AND ci.id = i.item ->> 'refId'
  LEFT JOIN public.products p ON p.gtin14 = ci.gtin14;
  v_items := private.apply_derived_taxation(p_org_id, v_unit, v_items);

  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) x WHERE x ->> 'kind' = 'product') THEN
    RAISE EXCEPTION 'no_products' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) x
    WHERE x ->> 'kind' = 'product' AND x ->> 'ncm' IS NULL) THEN
    RAISE EXCEPTION 'product_without_ncm' USING ERRCODE = 'P0001';
  END IF;

  IF v_purpose = 'sale' THEN
    SELECT * INTO v_document FROM public.nfe_documents
    WHERE org_id = p_org_id AND order_id = p_order_id AND status IN ('pending', 'authorized')
      AND purpose = 'sale';
    IF FOUND AND v_document.status = 'authorized' THEN
      RAISE EXCEPTION 'already_issued' USING ERRCODE = '23505';
    END IF;
  ELSE
    SELECT * INTO v_document FROM public.nfe_documents
    WHERE org_id = p_org_id AND returns_id = v_returned.id AND status = 'pending';
    v_lines := private.nfe_return_lines(p_org_id, v_returned, p_return_items, v_document.id);
    SELECT jsonb_agg(x || jsonb_build_object('quantity', (l ->> 'quantity')::numeric)
        ORDER BY (l ->> 'index')::int)
    INTO v_items
    FROM jsonb_array_elements(v_lines) l
    JOIN jsonb_array_elements(v_items) x ON (x ->> 'index')::int = (l ->> 'index')::int;
  END IF;

  IF v_document.id IS NOT NULL THEN
    UPDATE public.nfe_documents SET customer_id = v_customer_id,
      recipient = v_snapshot, returned_items = v_lines, updated_at = now()
    WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
  ELSE
    SELECT * INTO v_document FROM public.nfe_documents
    WHERE org_id = p_org_id AND order_id = p_order_id AND status = 'rejected'
      AND purpose = v_purpose AND returns_id IS NOT DISTINCT FROM v_returned.id
      AND environment = v_nfe.environment AND number_burned_at IS NULL
    ORDER BY created_at DESC LIMIT 1;
    IF v_document.id IS NOT NULL THEN
      UPDATE public.nfe_documents SET status = 'pending',
        customer_id = v_customer_id, recipient = v_snapshot, returned_items = v_lines, access_key = NULL, xml = NULL,
        status_code = NULL, status_message = NULL, updated_at = now()
      WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
    ELSE
      INSERT INTO public.nfe_documents (org_id, unit_id, order_id, customer_id,
        recipient, purpose, returns_id, returned_items, environment, series, number, created_by)
      VALUES (p_org_id, v_order.unit_id, p_order_id, v_customer_id, v_snapshot, v_purpose,
        v_returned.id, v_lines, v_nfe.environment, v_nfe.series, v_nfe.next_number,
        private.current_uid())
      RETURNING * INTO v_document;
      UPDATE public.unit_nfe_settings SET next_number = next_number + 1, updated_at = now()
      WHERE org_id = p_org_id AND unit_id = v_order.unit_id;
    END IF;
  END IF;

  PERFORM private.record_taxation(p_org_id, 'nfe', v_document.id, v_items);
  v_items := (SELECT coalesce(jsonb_agg(x - 'catalogFiscal' - 'taxation' ORDER BY n), '[]'::jsonb)
    FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(x, n));
  RETURN jsonb_build_object(
    'documentId', v_document.id,
    'pendingAccessKey', v_document.access_key,
    'environment', v_document.environment,
    'series', v_document.series,
    'number', v_document.number,
    'purpose', v_document.purpose,
    'returnsAccessKey', v_returned.access_key,
    'recipient', v_snapshot,
    'difal', v_difal,
    'contingency', CASE WHEN v_nfe.contingency IS NULL THEN NULL
      ELSE jsonb_build_object('type', v_nfe.contingency, 'reason', v_nfe.contingency_reason,
        'since', v_nfe.contingency_since) END,
    'buyerTaxId', NULL,
    'unit', jsonb_build_object(
      'id', v_unit.id,
      'name', v_unit.name,
      'address', v_unit.address,
      'fiscal', v_unit.fiscal,
      'taxIdentity', v_unit.tax_identity),
    'settings', jsonb_build_object(
      'stateRegistration', v_settings.state_registration,
      'cityIbgeCode', v_settings.city_ibge_code,
      'cscId', NULL,
      'defaultCfop', v_settings.default_cfop,
      'defaultCsosn', v_settings.default_csosn,
      'defaultPisCofinsCst', v_settings.default_pis_cofins_cst,
      'defaultIcmsCst', v_settings.default_icms_cst,
      'defaultIcmsRate', v_settings.default_icms_rate,
      'defaultPisRate', v_settings.default_pis_rate,
      'defaultCofinsRate', v_settings.default_cofins_rate,
      'defaultIbsCbsCst', v_settings.default_ibs_cbs_cst,
      'defaultIbsCbsClassification', v_settings.default_ibs_cbs_classification,
      'simplesIbsCbs', v_settings.simples_ibs_cbs),
    'order', jsonb_build_object(
      'id', v_order.id,
      'closedAt', v_order.closed_at,
      'paymentMethod', v_order.payment_method,
      'discountCents', v_order.discount_cents,
      'subtotalCents', v_order.subtotal_cents,
      'items', v_items));
END;
$$;

