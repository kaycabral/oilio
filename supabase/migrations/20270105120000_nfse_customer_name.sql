-- The NFS-e keeps the taker's name next to the CPF/CNPJ, so a replacement
-- reuses the taker of the replaced note (the Sefin requires the name, E0233).
ALTER TABLE public.nfse_documents ADD COLUMN customer_name text;
ALTER TABLE public.nfse_documents ADD CONSTRAINT nfse_documents_customer_name_shape
  CHECK (customer_name IS NULL OR (customer_tax_id IS NOT NULL
    AND char_length(customer_name) BETWEEN 2 AND 150));
GRANT SELECT (customer_name) ON public.nfse_documents TO authenticated;

DROP FUNCTION public.nfse_reserve(text, text, text, text);

-- Without a CPF/CNPJ, a replacement takes the replaced note's taker.
CREATE FUNCTION public.nfse_reserve(p_org_id text, p_order_id text, p_customer_tax_id text,
  p_replaces_document_id text, p_customer_name text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_order public.orders;
  v_unit public.units;
  v_settings public.unit_nfse_settings;
  v_document public.nfse_documents;
  v_replaced public.nfse_documents;
  v_customer text := nullif(regexp_replace(coalesce(p_customer_tax_id, ''), '\D', '', 'g'), '');
  v_customer_name text := nullif(left(btrim(coalesce(p_customer_name, '')), 150), '');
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

  SELECT * INTO v_settings FROM public.unit_nfse_settings
  WHERE org_id = p_org_id AND unit_id = v_order.unit_id FOR UPDATE;
  IF NOT FOUND OR NOT v_settings.enabled THEN
    RAISE EXCEPTION 'nfse_not_enabled' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.unit_nfce_settings
    WHERE org_id = p_org_id AND unit_id = v_order.unit_id
      AND certificate_secret_id IS NOT NULL) THEN
    RAISE EXCEPTION 'certificate_missing' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_unit FROM public.units WHERE org_id = p_org_id AND id = v_order.unit_id;
  IF v_unit.fiscal_kind <> 'company' THEN
    RAISE EXCEPTION 'unit_not_company' USING ERRCODE = 'P0001';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'refId', i.item ->> 'refId',
      'name', i.item ->> 'name',
      'quantity', (i.item ->> 'quantity')::numeric,
      'unitPriceCents', (i.item ->> 'unitPriceCents')::bigint,
      'fiscal', ci.fiscal) ORDER BY i.ordinality), '[]'::jsonb)
  INTO v_items
  FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ordinality)
  LEFT JOIN public.catalog_items ci ON ci.org_id = p_org_id AND ci.id = i.item ->> 'refId'
  WHERE i.item ->> 'kind' = 'service';

  IF jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'no_services' USING ERRCODE = 'P0001';
  END IF;

  IF p_replaces_document_id IS NOT NULL THEN
    SELECT * INTO v_replaced FROM public.nfse_documents
    WHERE org_id = p_org_id AND id = p_replaces_document_id AND order_id = p_order_id;
    IF NOT FOUND OR v_replaced.status <> 'issued' THEN
      RAISE EXCEPTION 'document_not_issued' USING ERRCODE = 'P0001';
    END IF;
    IF v_customer IS NULL THEN
      v_customer := v_replaced.customer_tax_id;
      v_customer_name := v_replaced.customer_name;
    END IF;
    SELECT * INTO v_document FROM public.nfse_documents
    WHERE org_id = p_org_id AND replaces_id = v_replaced.id AND status = 'pending';
  ELSE
    SELECT * INTO v_document FROM public.nfse_documents
    WHERE org_id = p_org_id AND order_id = p_order_id AND status IN ('pending', 'issued');
    IF FOUND AND v_document.status = 'issued' THEN
      RAISE EXCEPTION 'already_issued' USING ERRCODE = '23505';
    END IF;
  END IF;

  IF v_document.id IS NULL THEN
    SELECT * INTO v_document FROM public.nfse_documents
    WHERE org_id = p_org_id AND order_id = p_order_id AND status = 'rejected'
      AND environment = v_settings.environment
      AND replaces_id IS NOT DISTINCT FROM v_replaced.id
    ORDER BY created_at DESC LIMIT 1;
    IF v_document.id IS NOT NULL THEN
      UPDATE public.nfse_documents SET status = 'pending', customer_tax_id = v_customer,
        customer_name = CASE WHEN v_customer IS NULL THEN NULL ELSE v_customer_name END,
        xml = NULL, status_message = NULL, updated_at = now()
      WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
    ELSE
      INSERT INTO public.nfse_documents (org_id, unit_id, order_id, environment, series, number,
        customer_tax_id, customer_name, replaces_id, created_by)
      VALUES (p_org_id, v_order.unit_id, p_order_id, v_settings.environment, v_settings.series,
        v_settings.next_number, v_customer,
        CASE WHEN v_customer IS NULL THEN NULL ELSE v_customer_name END, v_replaced.id,
        private.current_uid())
      RETURNING * INTO v_document;
      UPDATE public.unit_nfse_settings SET next_number = next_number + 1, updated_at = now()
      WHERE org_id = p_org_id AND unit_id = v_order.unit_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'documentId', v_document.id,
    'pendingDpsId', v_document.dps_id,
    'environment', v_document.environment,
    'series', v_document.series,
    'number', v_document.number,
    'customerTaxId', v_document.customer_tax_id,
    'customerName', v_document.customer_name,
    'replaces', CASE WHEN v_replaced.id IS NULL THEN NULL
      ELSE jsonb_build_object('documentId', v_replaced.id, 'accessKey', v_replaced.access_key) END,
    'unit', jsonb_build_object(
      'id', v_unit.id,
      'name', v_unit.name,
      'timezone', v_unit.timezone,
      'fiscal', v_unit.fiscal,
      'taxIdentity', v_unit.tax_identity),
    'settings', jsonb_build_object(
      'municipalRegistration', v_settings.municipal_registration,
      'cityIbgeCode', v_settings.city_ibge_code,
      'defaultNationalCode', v_settings.default_national_code,
      'defaultNbs', v_settings.default_nbs,
      'issRate', v_settings.iss_rate,
      'simplesTaxRate', v_settings.simples_tax_rate,
      'specialRegime', v_settings.special_regime,
      'ibsCbs', v_settings.ibs_cbs,
      'operationCode', v_settings.operation_code,
      'defaultIbsCbsCst', v_settings.default_ibs_cbs_cst,
      'defaultIbsCbsClassification', v_settings.default_ibs_cbs_classification),
    'order', jsonb_build_object(
      'id', v_order.id,
      'closedAt', v_order.closed_at,
      'discountCents', v_order.discount_cents,
      'subtotalCents', v_order.subtotal_cents,
      'items', v_items));
END;
$$;

REVOKE ALL ON FUNCTION public.nfse_reserve(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfse_reserve(text, text, text, text, text) TO authenticated;
