-- Retail NFC-e: buyer identification above a value, scale labels, taxable
-- unit on products, offline contingency (tpEmis 9) and a retry queue that
-- transmits contingency invoices and recovers lost answers.
--
-- A contingency invoice is already valid for the consumer (its DANFCE is
-- printed at the sale) and must reach SEFAZ later: the sweep wakes the nfce
-- function through pg_net with the dispatch token, and the function takes
-- due documents with nfce_retry_take (FOR UPDATE SKIP LOCKED, backoff).

ALTER TABLE public.unit_nfce_settings
  ADD COLUMN buyer_id_threshold_cents bigint NOT NULL DEFAULT 1000000,
  ADD COLUMN scale_code_length smallint NOT NULL DEFAULT 5,
  ADD COLUMN scale_value text NOT NULL DEFAULT 'price',
  ADD COLUMN offline_contingency boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT unit_nfce_settings_buyer_threshold_check CHECK (buyer_id_threshold_cents >= 0),
  ADD CONSTRAINT unit_nfce_settings_scale_code_length_check CHECK (scale_code_length IN (4, 5, 6)),
  ADD CONSTRAINT unit_nfce_settings_scale_value_check CHECK (scale_value IN ('price', 'weight'));

GRANT SELECT (buyer_id_threshold_cents, scale_code_length, scale_value, offline_contingency)
  ON public.unit_nfce_settings TO authenticated;

ALTER TABLE public.catalog_items
  ADD CONSTRAINT catalog_items_fiscal_tax_unit CHECK (fiscal IS NULL OR fiscal -> 'taxUnit' IS NULL OR (
    fiscal #>> '{taxUnit,unit}' ~ '^[A-Za-z0-9]{1,6}$'
    AND jsonb_typeof(fiscal #> '{taxUnit,factor}') = 'number'
    AND (fiscal #>> '{taxUnit,factor}')::numeric > 0));

ALTER TABLE public.fiscal_documents
  ADD COLUMN emission_type smallint NOT NULL DEFAULT 1,
  ADD COLUMN contingency_since timestamptz,
  ADD COLUMN original_access_key text,
  ADD COLUMN original_xml text,
  ADD COLUMN retry_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN next_retry_at timestamptz,
  DROP CONSTRAINT fiscal_documents_status_check,
  ADD CONSTRAINT fiscal_documents_status_check
    CHECK (status IN ('pending', 'contingency', 'authorized', 'rejected', 'denied', 'cancelled')),
  ADD CONSTRAINT fiscal_documents_emission_type_check CHECK (emission_type IN (1, 9)),
  ADD CONSTRAINT fiscal_documents_original_key_format
    CHECK (original_access_key IS NULL OR original_access_key ~ '^[0-9]{44}$'),
  ADD CONSTRAINT fiscal_documents_contingency_shape CHECK (status <> 'contingency'
    OR (emission_type = 9 AND access_key IS NOT NULL AND xml IS NOT NULL
      AND contingency_since IS NOT NULL));

DROP INDEX public.fiscal_documents_one_live_per_order;
CREATE UNIQUE INDEX fiscal_documents_one_live_per_order ON public.fiscal_documents (org_id, order_id)
  WHERE status IN ('pending', 'contingency', 'authorized');
CREATE INDEX fiscal_documents_retry_due ON public.fiscal_documents (next_retry_at)
  WHERE status IN ('pending', 'contingency') AND next_retry_at IS NOT NULL;

CREATE FUNCTION public.save_unit_nfce_retail(p_org_id text, p_unit_id text,
  p_buyer_id_threshold_cents bigint, p_scale_code_length smallint, p_scale_value text,
  p_offline_contingency boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_settings public.unit_nfce_settings;
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_settings FROM public.unit_nfce_settings
  WHERE org_id = p_org_id AND unit_id = p_unit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'nfce_not_configured' USING ERRCODE = 'P0001';
  END IF;
  IF p_offline_contingency AND v_settings.csc_id IS NULL THEN
    RAISE EXCEPTION 'csc_required' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.unit_nfce_settings SET
    buyer_id_threshold_cents = p_buyer_id_threshold_cents,
    scale_code_length = p_scale_code_length,
    scale_value = p_scale_value,
    offline_contingency = p_offline_contingency,
    updated_at = now()
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
END;
$$;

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

CREATE OR REPLACE FUNCTION public.nfce_finish(p_org_id text, p_document_id text, p_status text,
  p_code integer, p_message text, p_protocol text, p_authorized_at timestamptz, p_xml text,
  p_danfe_html text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_status NOT IN ('authorized', 'rejected', 'denied') THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;
  UPDATE public.fiscal_documents SET
    status = p_status,
    status_code = p_code,
    status_message = p_message,
    protocol = p_protocol,
    authorized_at = p_authorized_at,
    xml = coalesce(p_xml, xml),
    danfe_html = coalesce(p_danfe_html, danfe_html),
    access_key = CASE WHEN p_status = 'rejected' THEN NULL ELSE access_key END,
    next_retry_at = NULL,
    updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status IN ('pending', 'contingency');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_pending' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

-- Service role: SEFAZ did not answer and the unit allows offline contingency.
CREATE FUNCTION public.nfce_enter_contingency(p_org_id text, p_document_id text,
  p_access_key text, p_xml text, p_total_cents bigint, p_since timestamptz, p_danfe_html text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.fiscal_documents SET
    status = 'contingency',
    emission_type = 9,
    original_access_key = access_key,
    original_xml = xml,
    access_key = p_access_key,
    xml = p_xml,
    total_cents = p_total_cents,
    contingency_since = p_since,
    danfe_html = p_danfe_html,
    status_code = NULL,
    status_message = NULL,
    retry_attempts = 0,
    next_retry_at = now() + interval '1 minute',
    updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_pending' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

-- Service role: the attempt sent before the contingency was authorized after
-- all, so the document goes back to it before the protocol is stored.
CREATE FUNCTION public.nfce_restore_original(p_org_id text, p_document_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.fiscal_documents SET access_key = original_access_key, xml = original_xml,
    emission_type = 1, contingency_since = NULL, status = 'pending', updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'contingency'
    AND original_access_key IS NOT NULL AND original_xml IS NOT NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_in_contingency' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

-- Service role: a pending attempt whose answer was lost goes to the queue.
CREATE FUNCTION public.nfce_schedule_recovery(p_org_id text, p_document_id text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.fiscal_documents SET next_retry_at = now() + interval '2 minutes',
    updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'pending' AND access_key IS NOT NULL
$$;

CREATE FUNCTION private.nfce_retry_payload(p_document public.fiscal_documents) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'orgId', p_document.org_id,
    'documentId', p_document.id,
    'unitId', p_document.unit_id,
    'status', p_document.status,
    'environment', p_document.environment,
    'accessKey', p_document.access_key,
    'originalAccessKey', p_document.original_access_key,
    'originalXml', p_document.original_xml,
    'totalCents', p_document.total_cents,
    'xml', p_document.xml,
    'state', u.address ->> 'state',
    'cnpj', regexp_replace(coalesce(u.fiscal ->> 'taxId', ''), '\D', '', 'g'))
  FROM public.units u WHERE u.org_id = p_document.org_id AND u.id = p_document.unit_id
$$;

-- Service role: claims due documents; the backoff doubles up to 30 minutes.
CREATE FUNCTION public.nfce_retry_take(p_limit integer) RETURNS SETOF jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH due AS (
    SELECT org_id, id FROM public.fiscal_documents
    WHERE next_retry_at <= now()
      AND (status = 'contingency' OR (status = 'pending' AND retry_attempts < 5))
    ORDER BY next_retry_at
    LIMIT least(greatest(p_limit, 1), 50)
    FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE public.fiscal_documents d SET
      retry_attempts = d.retry_attempts + 1,
      next_retry_at = now() + least(interval '30 minutes',
        interval '1 minute' * power(2, least(d.retry_attempts, 5))),
      updated_at = now()
    FROM due WHERE d.org_id = due.org_id AND d.id = due.id
    RETURNING d.*
  )
  SELECT private.nfce_retry_payload(claimed::public.fiscal_documents) FROM claimed
$$;

-- Called as the user: transmit a contingency invoice now instead of waiting.
CREATE FUNCTION public.nfce_begin_retransmit(p_org_id text, p_document_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_document public.fiscal_documents;
BEGIN
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_document FROM public.fiscal_documents
  WHERE org_id = p_org_id AND id = p_document_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.can_access_unit(p_org_id, v_document.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF v_document.status <> 'contingency' THEN
    RAISE EXCEPTION 'document_not_in_contingency' USING ERRCODE = 'P0001';
  END IF;
  RETURN private.nfce_retry_payload(v_document);
END;
$$;

CREATE FUNCTION private.wake_nfce_worker() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM net.http_post(
    url := private.vault_secret('oilio_functions_url') || '/functions/v1/nfce',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-oilio-dispatch-token', private.vault_secret('oilio_dispatch_token')),
    body := jsonb_build_object('action', 'retry'),
    timeout_milliseconds := 5000);
END
$$;

CREATE FUNCTION private.sweep_nfce() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.fiscal_documents
    WHERE status IN ('pending', 'contingency') AND next_retry_at <= now()) THEN
    PERFORM private.wake_nfce_worker();
  END IF;
END
$$;

SELECT cron.schedule('nfce-retry-sweep', '* * * * *', $$ SELECT private.sweep_nfce() $$);

REVOKE ALL ON FUNCTION public.save_unit_nfce_retail(text, text, bigint, smallint, text, boolean)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_unit_nfce_retail(text, text, bigint, smallint, text, boolean)
  TO authenticated;
REVOKE ALL ON FUNCTION public.nfce_begin_retransmit(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nfce_begin_retransmit(text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.nfce_enter_contingency(text, text, text, text, bigint, timestamptz,
  text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfce_enter_contingency(text, text, text, text, bigint, timestamptz,
  text) TO service_role;
REVOKE ALL ON FUNCTION public.nfce_restore_original(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfce_restore_original(text, text) TO service_role;
REVOKE ALL ON FUNCTION public.nfce_schedule_recovery(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfce_schedule_recovery(text, text) TO service_role;
REVOKE ALL ON FUNCTION public.nfce_retry_take(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfce_retry_take(integer) TO service_role;
REVOKE ALL ON FUNCTION private.nfce_retry_payload(public.fiscal_documents) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.wake_nfce_worker() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.sweep_nfce() FROM PUBLIC;
