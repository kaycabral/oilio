-- Limits found after the NF-e launch: DIFAL rates per destination state, partial
-- returns, and a warning when an offline-contingency NFC-e is rejected.

CREATE TABLE public.difal_state_rates (
  state text NOT NULL,
  internal_rate numeric(7, 4) NOT NULL,
  fcp_rate numeric(7, 4) NOT NULL DEFAULT 0,
  CONSTRAINT difal_state_rates_pkey PRIMARY KEY (state),
  CONSTRAINT difal_state_rates_state CHECK (state ~ '^[A-Z]{2}$'),
  CONSTRAINT difal_state_rates_range CHECK (
    internal_rate BETWEEN 0 AND 100 AND fcp_rate BETWEEN 0 AND 100)
);

INSERT INTO public.difal_state_rates (state, internal_rate, fcp_rate) VALUES
  ('AC', 19, 0), ('AL', 19, 1), ('AM', 20, 0), ('AP', 18, 0), ('BA', 20.5, 0),
  ('CE', 20, 0), ('DF', 20, 0), ('ES', 17, 0), ('GO', 19, 0), ('MA', 23, 0),
  ('MG', 18, 0), ('MS', 17, 0), ('MT', 17, 0), ('PA', 19, 0), ('PB', 20, 0),
  ('PE', 20.5, 0), ('PI', 22.5, 0), ('PR', 19.5, 0), ('RJ', 20, 2), ('RN', 20, 0),
  ('RO', 19.5, 0), ('RR', 20, 0), ('RS', 17, 0), ('SC', 17, 0), ('SE', 20, 0),
  ('SP', 18, 0), ('TO', 20, 0);

ALTER TABLE public.difal_state_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.difal_state_rates FORCE ROW LEVEL SECURITY;
GRANT SELECT ON public.difal_state_rates TO authenticated;
CREATE POLICY "difal_state_rates: signed in read" ON public.difal_state_rates
  FOR SELECT TO authenticated USING (true);

CREATE TABLE public.org_difal_rates (
  org_id text NOT NULL,
  state text NOT NULL,
  internal_rate numeric(7, 4) NOT NULL,
  fcp_rate numeric(7, 4) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT org_difal_rates_pkey PRIMARY KEY (org_id, state),
  CONSTRAINT org_difal_rates_org_fk FOREIGN KEY (org_id)
    REFERENCES public.orgs (org_id) ON DELETE CASCADE,
  CONSTRAINT org_difal_rates_state_fk FOREIGN KEY (state)
    REFERENCES public.difal_state_rates (state),
  CONSTRAINT org_difal_rates_range CHECK (
    internal_rate BETWEEN 0 AND 100 AND fcp_rate BETWEEN 0 AND 100)
);

ALTER TABLE public.org_difal_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_difal_rates FORCE ROW LEVEL SECURITY;
GRANT SELECT ON public.org_difal_rates TO authenticated;
CREATE POLICY "org_difal_rates: members read" ON public.org_difal_rates
  FOR SELECT TO authenticated USING (private.is_member(org_id));

CREATE FUNCTION public.save_org_difal_rate(p_org_id text, p_state text, p_internal_rate numeric,
  p_fcp_rate numeric)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.org_difal_rates (org_id, state, internal_rate, fcp_rate)
  VALUES (p_org_id, upper(p_state), p_internal_rate, coalesce(p_fcp_rate, 0))
  ON CONFLICT (org_id, state) DO UPDATE SET internal_rate = excluded.internal_rate,
    fcp_rate = excluded.fcp_rate, updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.save_org_difal_rate(text, text, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_org_difal_rate(text, text, numeric, numeric) TO authenticated;

CREATE FUNCTION public.reset_org_difal_rate(p_org_id text, p_state text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.org_difal_rates WHERE org_id = p_org_id AND state = upper(p_state);
END;
$$;

REVOKE ALL ON FUNCTION public.reset_org_difal_rate(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_org_difal_rate(text, text) TO authenticated;

ALTER TABLE public.catalog_items
  DROP CONSTRAINT catalog_items_fiscal_shape,
  ADD CONSTRAINT catalog_items_fiscal_shape CHECK (fiscal IS NULL OR (
    jsonb_typeof(fiscal) = 'object'
    AND (fiscal ->> 'origin' IS NULL OR fiscal ->> 'origin' ~ '^[0-8]$')
    AND (fiscal ->> 'cfop' IS NULL OR fiscal ->> 'cfop' ~ '^[0-9]{4}$')
    AND (fiscal #>> '{icms,code}' IS NULL OR fiscal #>> '{icms,code}' ~ '^[0-9]{2,3}$')
    AND (fiscal #>> '{pisCofins,cst}' IS NULL OR fiscal #>> '{pisCofins,cst}' ~ '^[0-9]{2}$')
    AND (fiscal #>> '{ibsCbs,cst}' IS NULL OR fiscal #>> '{ibsCbs,cst}' ~ '^[0-9]{3}$')
    AND (fiscal #>> '{ibsCbs,classification}' IS NULL
      OR fiscal #>> '{ibsCbs,classification}' ~ '^[0-9]{6}$')
    AND (fiscal #> '{difal,internalRate}' IS NULL
      OR (jsonb_typeof(fiscal #> '{difal,internalRate}') = 'number'
        AND (fiscal #>> '{difal,internalRate}')::numeric BETWEEN 0 AND 100))
    AND (fiscal #> '{difal,fcpRate}' IS NULL
      OR (jsonb_typeof(fiscal #> '{difal,fcpRate}') = 'number'
        AND (fiscal #>> '{difal,fcpRate}')::numeric BETWEEN 0 AND 100))));

ALTER TABLE public.nfe_documents ADD COLUMN returned_items jsonb;

UPDATE public.nfe_documents d SET returned_items = (
  SELECT coalesce(jsonb_agg(jsonb_build_object('index', (i.ordinality - 1)::int,
      'refId', i.item ->> 'refId', 'quantity', (i.item ->> 'quantity')::numeric)
      ORDER BY i.ordinality), '[]'::jsonb)
  FROM public.orders o, jsonb_array_elements(o.items) WITH ORDINALITY AS i(item, ordinality)
  WHERE o.org_id = d.org_id AND o.id = d.order_id AND i.item ->> 'kind' = 'product')
WHERE d.purpose = 'return';

ALTER TABLE public.nfe_documents
  ADD CONSTRAINT nfe_documents_returned_items_shape CHECK (
    (purpose = 'return') = (returned_items IS NOT NULL)
    AND (returned_items IS NULL OR jsonb_typeof(returned_items) = 'array'));

GRANT SELECT (returned_items) ON public.nfe_documents TO authenticated;

DROP INDEX public.nfe_documents_one_live_return;
CREATE UNIQUE INDEX nfe_documents_one_pending_return ON public.nfe_documents (org_id, returns_id)
  WHERE purpose = 'return' AND status = 'pending';

CREATE FUNCTION private.nfe_return_lines(p_org_id text, p_sale public.nfe_documents,
  p_requested jsonb, p_exclude_id text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_order public.orders;
  v_lines jsonb;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE org_id = p_org_id AND id = p_sale.order_id;

  WITH sold AS (
    SELECT (i.ordinality - 1)::int AS idx, i.item ->> 'refId' AS ref_id,
      (i.item ->> 'quantity')::numeric AS quantity
    FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ordinality)
    WHERE i.item ->> 'kind' = 'product'
  ), returned AS (
    SELECT (l ->> 'index')::int AS idx, sum((l ->> 'quantity')::numeric) AS quantity
    FROM public.nfe_documents d, jsonb_array_elements(d.returned_items) l
    WHERE d.org_id = p_org_id AND d.returns_id = p_sale.id
      AND d.status IN ('pending', 'authorized') AND d.id IS DISTINCT FROM p_exclude_id
    GROUP BY 1
  ), requested AS (
    SELECT s.idx, s.ref_id, s.quantity AS sold, coalesce(r.quantity, 0) AS already,
      CASE WHEN p_requested IS NULL THEN s.quantity - coalesce(r.quantity, 0)
        ELSE coalesce((SELECT sum((q ->> 'quantity')::numeric)
          FROM jsonb_array_elements(p_requested) q WHERE (q ->> 'index')::int = s.idx), 0)
      END AS wanted
    FROM sold s LEFT JOIN returned r ON r.idx = s.idx
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('index', idx, 'refId', ref_id,
      'quantity', wanted) ORDER BY idx) FILTER (WHERE wanted > 0), '[]'::jsonb)
  INTO v_lines FROM requested;

  IF p_requested IS NOT NULL AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_requested) q
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ordinality)
      WHERE i.ordinality - 1 = (q ->> 'index')::int AND i.item ->> 'kind' = 'product')
      OR (q ->> 'quantity')::numeric <= 0) THEN
    RAISE EXCEPTION 'invalid_return_items' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    WITH sold AS (
      SELECT (i.ordinality - 1)::int AS idx, (i.item ->> 'quantity')::numeric AS quantity
      FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ordinality)
    ), returned AS (
      SELECT (l ->> 'index')::int AS idx, sum((l ->> 'quantity')::numeric) AS quantity
      FROM (
        SELECT l FROM public.nfe_documents d, jsonb_array_elements(d.returned_items) l
        WHERE d.org_id = p_org_id AND d.returns_id = p_sale.id
          AND d.status IN ('pending', 'authorized') AND d.id IS DISTINCT FROM p_exclude_id
        UNION ALL
        SELECT l FROM jsonb_array_elements(v_lines) l
      ) x
      GROUP BY 1
    )
    SELECT 1 FROM returned r JOIN sold s USING (idx) WHERE r.quantity > s.quantity) THEN
    RAISE EXCEPTION 'return_exceeds_sold' USING ERRCODE = '23514';
  END IF;

  IF jsonb_array_length(v_lines) = 0 THEN
    RAISE EXCEPTION 'nothing_to_return' USING ERRCODE = 'P0001';
  END IF;
  RETURN v_lines;
END;
$$;

REVOKE ALL ON FUNCTION private.nfe_return_lines(text, public.nfe_documents, jsonb, text)
  FROM PUBLIC, anon, authenticated;

DROP FUNCTION public.nfe_reserve(text, text, text, text);

CREATE FUNCTION public.nfe_reserve(p_org_id text, p_order_id text, p_recipient_id text,
  p_returns_document_id text, p_return_items jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_order public.orders;
  v_unit public.units;
  v_settings public.unit_nfce_settings;
  v_nfe public.unit_nfe_settings;
  v_recipient public.fiscal_recipients;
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
    SELECT * INTO v_recipient FROM public.fiscal_recipients
    WHERE org_id = p_org_id AND id = v_returned.recipient_id;
  ELSE
    SELECT * INTO v_recipient FROM public.fiscal_recipients
    WHERE org_id = p_org_id AND id = p_recipient_id;
  END IF;
  IF v_recipient.id IS NULL OR v_recipient.anonymized_at IS NOT NULL THEN
    RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
  END IF;
  v_snapshot := jsonb_build_object('taxId', v_recipient.tax_id, 'name', v_recipient.name,
    'stateRegistration', v_recipient.state_registration,
    'ieIndicator', v_recipient.ie_indicator, 'email', v_recipient.email,
    'street', v_recipient.street, 'number', v_recipient.number,
    'complement', v_recipient.complement, 'district', v_recipient.district,
    'cityIbgeCode', v_recipient.city_ibge_code, 'cityName', v_recipient.city_name,
    'state', v_recipient.state, 'postalCode', v_recipient.postal_code);

  SELECT jsonb_build_object('internalRate', coalesce(o.internal_rate, s.internal_rate),
      'fcpRate', coalesce(o.fcp_rate, s.fcp_rate))
  INTO v_difal
  FROM public.difal_state_rates s
  LEFT JOIN public.org_difal_rates o ON o.org_id = p_org_id AND o.state = s.state
  WHERE s.state = v_recipient.state;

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
      'fiscal', ci.fiscal,
      'index', (i.ordinality - 1)::int) ORDER BY i.ordinality), '[]'::jsonb)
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
    UPDATE public.nfe_documents SET recipient_id = v_recipient.id, recipient = v_snapshot,
      returned_items = v_lines, updated_at = now()
    WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
  ELSE
    SELECT * INTO v_document FROM public.nfe_documents
    WHERE org_id = p_org_id AND order_id = p_order_id AND status = 'rejected'
      AND purpose = v_purpose AND returns_id IS NOT DISTINCT FROM v_returned.id
      AND environment = v_nfe.environment
    ORDER BY created_at DESC LIMIT 1;
    IF v_document.id IS NOT NULL THEN
      UPDATE public.nfe_documents SET status = 'pending', recipient_id = v_recipient.id,
        recipient = v_snapshot, returned_items = v_lines, access_key = NULL, xml = NULL,
        status_code = NULL, status_message = NULL, updated_at = now()
      WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
    ELSE
      INSERT INTO public.nfe_documents (org_id, unit_id, order_id, recipient_id, recipient,
        purpose, returns_id, returned_items, environment, series, number, created_by)
      VALUES (p_org_id, v_order.unit_id, p_order_id, v_recipient.id, v_snapshot, v_purpose,
        v_returned.id, v_lines, v_nfe.environment, v_nfe.series, v_nfe.next_number,
        private.current_uid())
      RETURNING * INTO v_document;
      UPDATE public.unit_nfe_settings SET next_number = next_number + 1, updated_at = now()
      WHERE org_id = p_org_id AND unit_id = v_order.unit_id;
    END IF;
  END IF;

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

REVOKE ALL ON FUNCTION public.nfe_reserve(text, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfe_reserve(text, text, text, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.nfe_finish(p_org_id text, p_document_id text, p_status text,
  p_code integer, p_message text, p_protocol text, p_authorized_at timestamptz, p_xml text,
  p_danfe_html text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_document public.nfe_documents;
BEGIN
  IF p_status NOT IN ('authorized', 'rejected', 'denied') THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;
  UPDATE public.nfe_documents SET status = p_status, status_code = p_code,
    status_message = p_message, protocol = p_protocol, authorized_at = p_authorized_at,
    xml = coalesce(p_xml, xml), danfe_html = p_danfe_html, updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'pending'
  RETURNING * INTO v_document;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_pending' USING ERRCODE = 'P0001';
  END IF;
  IF p_status = 'authorized' AND v_document.purpose = 'return' THEN
    UPDATE public.catalog_items c
    SET unit_stock = jsonb_set(c.unit_stock, ARRAY[v_document.unit_id],
        to_jsonb(coalesce((c.unit_stock ->> v_document.unit_id)::numeric, 0) + r.quantity)),
      updated_at = now()
    FROM (
      SELECT l ->> 'refId' AS ref_id, sum((l ->> 'quantity')::numeric) AS quantity
      FROM jsonb_array_elements(v_document.returned_items) l
      GROUP BY 1
    ) r
    WHERE c.org_id = p_org_id AND c.id = r.ref_id AND c.kind = 'product';
  END IF;
END;
$$;

ALTER TABLE public.fiscal_documents
  ADD COLUMN contingency_rejected_at timestamptz;

GRANT SELECT (contingency_rejected_at) ON public.fiscal_documents TO authenticated;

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
    contingency_rejected_at = CASE
      WHEN p_status = 'authorized' THEN NULL
      WHEN status = 'contingency' THEN now()
      ELSE contingency_rejected_at END,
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
