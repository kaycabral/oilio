-- Stored taxation goes away (#580, ADR 0026): since #579 every NFC-e and NF-e
-- derives CFOP, CST/CSOSN, ICMS and PIS/COFINS/IBS/CBS at issue time, so the
-- unit tax defaults and the codes kept in catalog_items.fiscal are dead data.
-- The catalog keeps only identification (origin, tax unit, service codes and
-- the service IBS/CBS the NFS-e reads; NCM/CEST stay in their columns). The normal regime moves to the unit, so a
-- unit that issues only NF-e can tell it too.

ALTER TABLE public.units ADD COLUMN normal_regime text
  CONSTRAINT units_normal_regime_known CHECK (normal_regime IN ('presumido', 'real'));

UPDATE public.units u SET normal_regime = s.normal_regime
FROM public.unit_nfce_settings s
WHERE s.org_id = u.org_id AND s.unit_id = u.id AND s.normal_regime IS NOT NULL;

DROP FUNCTION public.save_unit_nfce_settings(text, text, boolean, text, text, integer, integer,
  text, text, text, text, text, text, numeric, numeric, numeric, text, text, boolean);

ALTER TABLE public.unit_nfce_settings
  DROP COLUMN normal_regime,
  DROP COLUMN default_cfop,
  DROP COLUMN default_csosn,
  DROP COLUMN default_pis_cofins_cst,
  DROP COLUMN default_icms_cst,
  DROP COLUMN default_icms_rate,
  DROP COLUMN default_pis_rate,
  DROP COLUMN default_cofins_rate,
  DROP COLUMN default_ibs_cbs_cst,
  DROP COLUMN default_ibs_cbs_classification;

CREATE OR REPLACE FUNCTION private.apply_derived_taxation(p_org_id text, p_unit units, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uf text := upper(p_unit.address ->> 'state');
  v_rate numeric;
  v_on date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_result jsonb := '[]'::jsonb;
  v_item jsonb;
  v_product public.products;
  v_derived jsonb;
BEGIN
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
      p_unit.normal_regime, v_uf, v_rate, v_on, v_product.ncm, v_product.cest,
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
$function$;
CREATE OR REPLACE FUNCTION public.nfce_reserve(p_org_id text, p_order_id text, p_buyer_tax_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION public.nfe_reserve(p_org_id text, p_order_id text, p_returns_document_id text, p_return_items jsonb DEFAULT NULL::jsonb, p_customer_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      'simplesIbsCbs', v_settings.simples_ibs_cbs),
    'order', jsonb_build_object(
      'id', v_order.id,
      'closedAt', v_order.closed_at,
      'paymentMethod', v_order.payment_method,
      'discountCents', v_order.discount_cents,
      'subtotalCents', v_order.subtotal_cents,
      'items', v_items));
END;
$function$;
CREATE FUNCTION public.save_unit_nfce_settings(p_org_id text, p_unit_id text, p_enabled boolean, p_state_registration text, p_city_ibge_code text, p_series integer, p_next_number integer, p_csc_id text, p_csc_secret text, p_simples_ibs_cbs boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_settings public.unit_nfce_settings;
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.units
    WHERE org_id = p_org_id AND id = p_unit_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'unit_not_found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.unit_nfce_settings (org_id, unit_id) VALUES (p_org_id, p_unit_id)
  ON CONFLICT DO NOTHING;
  SELECT * INTO v_settings FROM public.unit_nfce_settings
  WHERE org_id = p_org_id AND unit_id = p_unit_id FOR UPDATE;

  IF EXISTS (SELECT 1 FROM public.fiscal_documents
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND environment = private.fiscal_environment()
      AND series = p_series AND number >= p_next_number) THEN
    RAISE EXCEPTION 'number_already_used' USING ERRCODE = '23505';
  END IF;

  UPDATE public.unit_nfce_settings SET
    enabled = p_enabled,
    environment = private.fiscal_environment(),
    state_registration = nullif(regexp_replace(coalesce(p_state_registration, ''), '\D', '', 'g'), ''),
    city_ibge_code = nullif(btrim(p_city_ibge_code), ''),
    series = p_series,
    next_number = p_next_number,
    csc_id = nullif(btrim(p_csc_id), ''),
    csc_secret_id = CASE WHEN nullif(btrim(p_csc_secret), '') IS NULL THEN v_settings.csc_secret_id
      ELSE private.replace_secret(v_settings.csc_secret_id, btrim(p_csc_secret),
        'nfce-csc:' || p_org_id || ':' || p_unit_id) END,
    simples_ibs_cbs = p_simples_ibs_cbs,
    updated_at = now()
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.save_unit_nfce_settings(text, text, boolean, text, text, integer,
  integer, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_unit_nfce_settings(text, text, boolean, text, text, integer,
  integer, text, text, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_unit_normal_regime(p_org_id text, p_unit_id text, p_normal_regime text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF p_normal_regime IS NULL OR p_normal_regime NOT IN ('presumido', 'real') THEN
    RAISE EXCEPTION 'invalid_normal_regime' USING ERRCODE = '22023';
  END IF;
  UPDATE public.units SET normal_regime = p_normal_regime, updated_at = now()
  WHERE org_id = p_org_id AND id = p_unit_id AND archived_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unit_not_found' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

DROP FUNCTION public.apply_catalog_icms(text, jsonb);
DROP FUNCTION public.apply_catalog_classification(text, jsonb, jsonb, text);

ALTER TABLE public.catalog_items
  DROP CONSTRAINT catalog_items_icms_code_known,
  DROP CONSTRAINT catalog_items_cfop_5405_requires_st,
  DROP CONSTRAINT catalog_items_st_requires_cest,
  DROP CONSTRAINT catalog_items_fiscal_shape;

DROP FUNCTION private.is_icms_st_code(text);
DROP FUNCTION private.is_icms_code(text);

CREATE FUNCTION private.strip_catalog_taxation()
RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.fiscal IS NOT NULL AND jsonb_typeof(NEW.fiscal) = 'object' THEN
    NEW.fiscal := NEW.fiscal - 'cfop' - 'icms' - 'pisCofins' - 'difal';
    IF NEW.kind = 'product' THEN
      NEW.fiscal := NEW.fiscal - 'ibsCbs';
    END IF;
    NEW.fiscal := nullif(NEW.fiscal, '{}'::jsonb);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.strip_catalog_taxation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER catalog_items_strip_taxation
  BEFORE INSERT OR UPDATE OF fiscal ON public.catalog_items
  FOR EACH ROW EXECUTE FUNCTION private.strip_catalog_taxation();

UPDATE public.catalog_items
SET fiscal = fiscal
WHERE fiscal ?| ARRAY['cfop', 'icms', 'pisCofins', 'difal']
  OR (kind = 'product' AND fiscal ? 'ibsCbs');

ALTER TABLE public.catalog_items ADD CONSTRAINT catalog_items_fiscal_shape CHECK (
  fiscal IS NULL OR (
    jsonb_typeof(fiscal) = 'object'
    AND NOT fiscal ?| ARRAY['cfop', 'icms', 'pisCofins', 'difal']
    AND (kind = 'service' OR NOT fiscal ? 'ibsCbs')
    AND (fiscal ->> 'origin' IS NULL OR fiscal ->> 'origin' ~ '^[0-8]$')
    AND (fiscal #>> '{ibsCbs,cst}' IS NULL OR fiscal #>> '{ibsCbs,cst}' ~ '^[0-9]{3}$')
    AND (fiscal #>> '{ibsCbs,classification}' IS NULL
      OR fiscal #>> '{ibsCbs,classification}' ~ '^[0-9]{6}$')));
