-- CPF on the note and the customer of a sale (#485, #487). The checkout and
-- the sale's note panel look a customer up by id or by the CPF/CNPJ typed for
-- the note (only customers of the unit, only for who charges), link a closed
-- sale without customer to the customer found (and undo it), and save the CPF
-- on a customer that has none. The NFC-e carries the consumer name only when
-- the note goes to the sale's own customer (the typed id is theirs). Nothing
-- here creates a customer.

CREATE FUNCTION public.sale_customer(p_org_id text, p_unit_id text, p_customer_id text,
  p_tax_id text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_tax text := nullif(regexp_replace(coalesce(p_tax_id, ''), '\D', '', 'g'), '');
  v_id text := nullif(btrim(coalesce(p_customer_id, '')), '');
  v_found jsonb;
BEGIN
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF v_id IS NULL AND (v_tax IS NULL OR v_tax !~ '^([0-9]{11}|[0-9]{14})$') THEN
    RETURN NULL;
  END IF;
  IF v_id IS NULL THEN
    v_id := private.org_customer_with_tax_id(p_org_id, v_tax, NULL);
  END IF;

  SELECT jsonb_build_object('id', c.id, 'name', coalesce(u.display_name, ''),
      'mobile', coalesce(u.mobile, ''), 'taxId', u.tax_identity ->> 'taxId')
  INTO v_found
  FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = p_org_id AND c.id = v_id AND c.deactivated_at IS NULL
    AND c.id IN (SELECT public.customer_ids_in_unit(p_org_id, p_unit_id));
  RETURN v_found;
END
$$;
REVOKE ALL ON FUNCTION public.sale_customer(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sale_customer(text, text, text, text) TO authenticated, service_role;

CREATE FUNCTION public.save_customer_tax_id(p_org_id text, p_customer_id text, p_tax_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_tax text := regexp_replace(coalesce(p_tax_id, ''), '\D', '', 'g');
  v_user text;
  v_claimed timestamptz;
  v_identity jsonb;
BEGIN
  IF NOT (private.can(p_org_id, 'canCharge') OR private.can(p_org_id, 'canManageCustomers')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF v_tax !~ '^[0-9]{11}$' THEN
    RAISE EXCEPTION 'invalid_tax_id' USING ERRCODE = '22023';
  END IF;

  SELECT c.user_id, u.claimed_at, u.tax_identity INTO v_user, v_claimed, v_identity
  FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = p_org_id AND c.id = p_customer_id AND c.deactivated_at IS NULL
  FOR UPDATE OF u;
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'customer_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_claimed IS NOT NULL THEN
    RAISE EXCEPTION 'customer manages their own profile' USING ERRCODE = '42501';
  END IF;
  IF v_identity IS NOT NULL AND v_identity <> 'null'::jsonb THEN
    RAISE EXCEPTION 'tax_id_on_file' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('customer-tax-id:' || p_org_id || ':' || v_tax));
  IF private.org_customer_with_tax_id(p_org_id, v_tax, v_user) IS NOT NULL THEN
    RAISE EXCEPTION 'duplicate key value violates unique constraint "customers_org_tax_id_unique"'
      USING ERRCODE = '23505';
  END IF;

  UPDATE public.users SET tax_identity = private.customer_tax_identity(v_tax, NULL, NULL, NULL),
    updated_at = now()
  WHERE uid = v_user;
END
$$;
REVOKE ALL ON FUNCTION public.save_customer_tax_id(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_customer_tax_id(text, text, text) TO authenticated, service_role;

CREATE FUNCTION public.link_order_customer(p_org_id text, p_order_id text, p_customer_id text,
  p_expected_customer_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_order public.orders;
  v_customer text := nullif(btrim(coalesce(p_customer_id, '')), '');
  v_expected text := nullif(btrim(coalesce(p_expected_customer_id, '')), '');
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
  IF v_order.customer_id IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'order_changed' USING ERRCODE = '40001';
  END IF;
  IF (v_customer IS NULL) = (v_expected IS NULL) THEN
    RAISE EXCEPTION 'invalid_link' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_order.items) i
    WHERE coalesce(i ->> 'coverage', 'sale') <> 'sale') THEN
    RAISE EXCEPTION 'order_has_plan_items' USING ERRCODE = 'P0001';
  END IF;
  IF v_customer IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.customers c
    WHERE c.org_id = p_org_id AND c.id = v_customer AND c.deactivated_at IS NULL
      AND c.id IN (SELECT public.customer_ids_in_unit(p_org_id, v_order.unit_id))) THEN
    RAISE EXCEPTION 'customer_not_found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.orders SET customer_id = v_customer, updated_at = now()
  WHERE org_id = p_org_id AND id = p_order_id;
END
$$;
REVOKE ALL ON FUNCTION public.link_order_customer(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_order_customer(text, text, text, text) TO authenticated, service_role;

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
