-- A retry of an NFC-e that never reached SEFAZ (pending, no access key) keeps
-- its reserved number but must take the buyer typed now: before, a first try
-- refused for the missing CPF (above the unit threshold) pinned the empty buyer
-- and every retry failed the same way. Once transmitted, the buyer is frozen.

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
      'gtin14', ci.gtin14,
      'ncm', coalesce(ci.ncm, p.ncm),
      'cest', coalesce(ci.cest, p.cest),
      'fiscal', ci.fiscal) ORDER BY i.ordinality), '[]'::jsonb)
  INTO v_items
  FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ordinality)
  LEFT JOIN public.catalog_items ci ON ci.org_id = p_org_id AND ci.id = i.item ->> 'refId'
  LEFT JOIN public.products p ON p.gtin14 = ci.gtin14;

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
      AND environment = v_settings.environment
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

  RETURN jsonb_build_object(
    'documentId', v_document.id,
    'pendingAccessKey', v_document.access_key,
    'environment', v_document.environment,
    'series', v_document.series,
    'number', v_document.number,
    'buyerTaxId', v_document.buyer_tax_id,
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
      'discountCents', v_order.discount_cents,
      'subtotalCents', v_order.subtotal_cents,
      'items', v_items));
END;
$$;

