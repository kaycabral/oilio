-- NF-e (model 55): a unit issues the invoice of a closed order's products to
-- an identified recipient (company or person, with address and state
-- registration) through the `nfce` Edge Function, which also handles NFC-e.
-- The certificate, state registration and tax defaults are the unit's NFC-e
-- ones (unit_nfce_settings); unit_nfe_settings holds the model 55 series and
-- the SVC contingency switch.
--
-- fiscal_recipients: the org's recipients (PII on the row, anonymized by
-- clearing it). nfe_documents keeps every attempt with a snapshot of the
-- recipient; a return (purpose 'return', finNFe 4) points at the sale it
-- returns. nfe_events keeps the correction letters (CC-e).

CREATE TABLE public.fiscal_recipients (
  org_id text NOT NULL,
  id text NOT NULL DEFAULT gen_random_uuid()::text,
  tax_id text,
  name text,
  state_registration text,
  ie_indicator smallint NOT NULL DEFAULT 9,
  email text,
  street text,
  number text,
  complement text,
  district text,
  city_ibge_code text,
  city_name text,
  state text,
  postal_code text,
  anonymized_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fiscal_recipients_pkey PRIMARY KEY (org_id, id),
  CONSTRAINT fiscal_recipients_org_fk FOREIGN KEY (org_id)
    REFERENCES public.orgs (org_id) ON DELETE CASCADE,
  CONSTRAINT fiscal_recipients_complete CHECK (anonymized_at IS NOT NULL OR (
    tax_id ~ '^([0-9]{11}|[0-9]{14})$'
    AND char_length(btrim(name)) BETWEEN 2 AND 60
    AND char_length(btrim(street)) BETWEEN 1 AND 60
    AND char_length(btrim(number)) BETWEEN 1 AND 60
    AND char_length(btrim(district)) BETWEEN 1 AND 60
    AND city_ibge_code ~ '^[0-9]{7}$'
    AND char_length(btrim(city_name)) BETWEEN 2 AND 60
    AND state ~ '^[A-Z]{2}$'
    AND postal_code ~ '^[0-9]{8}$')),
  CONSTRAINT fiscal_recipients_ie_indicator_check CHECK (ie_indicator IN (1, 2, 9)),
  CONSTRAINT fiscal_recipients_ie_shape CHECK (
    (ie_indicator = 1) = (state_registration IS NOT NULL)
    AND (state_registration IS NULL OR state_registration ~ '^[0-9P]{2,14}$')),
  CONSTRAINT fiscal_recipients_email_length CHECK (email IS NULL OR char_length(email) <= 60)
);

CREATE UNIQUE INDEX fiscal_recipients_tax_id_unique ON public.fiscal_recipients (org_id, tax_id)
  WHERE anonymized_at IS NULL;

ALTER TABLE public.fiscal_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_recipients FORCE ROW LEVEL SECURITY;
GRANT SELECT ON public.fiscal_recipients TO authenticated;
CREATE POLICY "fiscal_recipients: chargers read" ON public.fiscal_recipients
  FOR SELECT TO authenticated
  USING (private.can(org_id, 'canCharge'));

CREATE TABLE public.unit_nfe_settings (
  org_id text NOT NULL,
  unit_id text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  environment text NOT NULL DEFAULT 'homologation',
  series integer NOT NULL DEFAULT 1,
  next_number integer NOT NULL DEFAULT 1,
  contingency text,
  contingency_reason text,
  contingency_since timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unit_nfe_settings_pkey PRIMARY KEY (org_id, unit_id),
  CONSTRAINT unit_nfe_settings_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE CASCADE,
  CONSTRAINT unit_nfe_settings_environment_check
    CHECK (environment IN ('homologation', 'production')),
  CONSTRAINT unit_nfe_settings_series_range CHECK (series BETWEEN 0 AND 889),
  CONSTRAINT unit_nfe_settings_next_number_range CHECK (next_number BETWEEN 1 AND 999999999),
  CONSTRAINT unit_nfe_settings_contingency_shape CHECK (
    (contingency IS NULL AND contingency_reason IS NULL AND contingency_since IS NULL)
    OR (contingency IN ('svc-an', 'svc-rs') AND contingency_since IS NOT NULL
      AND char_length(btrim(contingency_reason)) BETWEEN 15 AND 256))
);

ALTER TABLE public.unit_nfe_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unit_nfe_settings FORCE ROW LEVEL SECURITY;
GRANT SELECT ON public.unit_nfe_settings TO authenticated;
CREATE POLICY "unit_nfe_settings: members read" ON public.unit_nfe_settings
  FOR SELECT TO authenticated
  USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

CREATE TABLE public.nfe_documents (
  org_id text NOT NULL,
  id text NOT NULL DEFAULT gen_random_uuid()::text,
  unit_id text NOT NULL,
  order_id text NOT NULL,
  recipient_id text NOT NULL,
  recipient jsonb NOT NULL,
  purpose text NOT NULL DEFAULT 'sale',
  returns_id text,
  environment text NOT NULL,
  series integer NOT NULL,
  number integer NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  emission_type smallint,
  access_key text,
  status_code integer,
  status_message text,
  protocol text,
  authorized_at timestamptz,
  total_cents bigint,
  xml text,
  danfe_html text,
  cancel_reason text,
  cancel_protocol text,
  cancel_xml text,
  cancelled_at timestamptz,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nfe_documents_pkey PRIMARY KEY (org_id, id),
  CONSTRAINT nfe_documents_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE RESTRICT,
  CONSTRAINT nfe_documents_order_fk FOREIGN KEY (org_id, order_id)
    REFERENCES public.orders (org_id, id) ON DELETE RESTRICT,
  CONSTRAINT nfe_documents_recipient_fk FOREIGN KEY (org_id, recipient_id)
    REFERENCES public.fiscal_recipients (org_id, id) ON DELETE RESTRICT,
  CONSTRAINT nfe_documents_returns_fk FOREIGN KEY (org_id, returns_id)
    REFERENCES public.nfe_documents (org_id, id) ON DELETE RESTRICT,
  CONSTRAINT nfe_documents_purpose_check CHECK (purpose IN ('sale', 'return')
    AND (purpose = 'return') = (returns_id IS NOT NULL)),
  CONSTRAINT nfe_documents_environment_check
    CHECK (environment IN ('homologation', 'production')),
  CONSTRAINT nfe_documents_status_check
    CHECK (status IN ('pending', 'authorized', 'rejected', 'denied', 'cancelled')),
  CONSTRAINT nfe_documents_access_key_format
    CHECK (access_key IS NULL OR access_key ~ '^[0-9]{44}$'),
  CONSTRAINT nfe_documents_authorized_shape CHECK (status NOT IN ('authorized', 'cancelled')
    OR (access_key IS NOT NULL AND protocol IS NOT NULL AND xml IS NOT NULL
      AND authorized_at IS NOT NULL)),
  CONSTRAINT nfe_documents_cancelled_shape
    CHECK (status <> 'cancelled' OR cancelled_at IS NOT NULL),
  CONSTRAINT nfe_documents_number_unique UNIQUE (org_id, unit_id, environment, series, number)
);

CREATE UNIQUE INDEX nfe_documents_access_key_unique ON public.nfe_documents (access_key);
CREATE UNIQUE INDEX nfe_documents_one_live_sale ON public.nfe_documents (org_id, order_id)
  WHERE purpose = 'sale' AND status IN ('pending', 'authorized');
CREATE UNIQUE INDEX nfe_documents_one_live_return ON public.nfe_documents (org_id, returns_id)
  WHERE status IN ('pending', 'authorized');
CREATE INDEX nfe_documents_order ON public.nfe_documents (org_id, order_id);

ALTER TABLE public.nfe_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nfe_documents FORCE ROW LEVEL SECURITY;
GRANT SELECT (org_id, id, unit_id, order_id, recipient_id, recipient, purpose, returns_id,
  environment, series, number, status, emission_type, access_key, status_code, status_message,
  protocol, authorized_at, total_cents, danfe_html, cancel_reason, cancel_protocol, cancelled_at,
  created_by, created_at, updated_at)
  ON public.nfe_documents TO authenticated;
CREATE POLICY "nfe_documents: members read" ON public.nfe_documents
  FOR SELECT TO authenticated
  USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

CREATE TABLE public.nfe_events (
  org_id text NOT NULL,
  id text NOT NULL DEFAULT gen_random_uuid()::text,
  document_id text NOT NULL,
  unit_id text NOT NULL,
  sequence smallint NOT NULL,
  correction text NOT NULL,
  protocol text NOT NULL,
  xml text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nfe_events_pkey PRIMARY KEY (org_id, id),
  CONSTRAINT nfe_events_document_fk FOREIGN KEY (org_id, document_id)
    REFERENCES public.nfe_documents (org_id, id) ON DELETE RESTRICT,
  CONSTRAINT nfe_events_sequence_range CHECK (sequence BETWEEN 1 AND 20),
  CONSTRAINT nfe_events_correction_length
    CHECK (char_length(btrim(correction)) BETWEEN 15 AND 1000),
  CONSTRAINT nfe_events_sequence_unique UNIQUE (org_id, document_id, sequence)
);

ALTER TABLE public.nfe_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nfe_events FORCE ROW LEVEL SECURITY;
GRANT SELECT (org_id, id, document_id, unit_id, sequence, correction, protocol, created_by,
  created_at)
  ON public.nfe_events TO authenticated;
CREATE POLICY "nfe_events: members read" ON public.nfe_events
  FOR SELECT TO authenticated
  USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

CREATE FUNCTION public.save_fiscal_recipient(p_org_id text, p_id text, p_tax_id text,
  p_name text, p_state_registration text, p_ie_indicator smallint, p_email text, p_street text,
  p_number text, p_complement text, p_district text, p_city_ibge_code text, p_city_name text,
  p_state text, p_postal_code text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id text;
BEGIN
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.fiscal_recipients AS r (org_id, id, tax_id, name, state_registration,
    ie_indicator, email, street, number, complement, district, city_ibge_code, city_name, state,
    postal_code)
  VALUES (p_org_id, coalesce(nullif(p_id, ''), gen_random_uuid()::text),
    regexp_replace(coalesce(p_tax_id, ''), '\D', '', 'g'), btrim(p_name),
    nullif(btrim(coalesce(p_state_registration, '')), ''), p_ie_indicator,
    nullif(btrim(coalesce(p_email, '')), ''), btrim(p_street), btrim(p_number),
    nullif(btrim(coalesce(p_complement, '')), ''), btrim(p_district), p_city_ibge_code,
    btrim(p_city_name), upper(p_state), regexp_replace(coalesce(p_postal_code, ''), '\D', '', 'g'))
  ON CONFLICT (org_id, id) DO UPDATE SET
    tax_id = excluded.tax_id,
    name = excluded.name,
    state_registration = excluded.state_registration,
    ie_indicator = excluded.ie_indicator,
    email = excluded.email,
    street = excluded.street,
    number = excluded.number,
    complement = excluded.complement,
    district = excluded.district,
    city_ibge_code = excluded.city_ibge_code,
    city_name = excluded.city_name,
    state = excluded.state,
    postal_code = excluded.postal_code,
    updated_at = now()
  WHERE r.anonymized_at IS NULL
  RETURNING r.id INTO v_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_id;
END;
$$;

CREATE FUNCTION public.anonymize_fiscal_recipient(p_org_id text, p_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.fiscal_recipients SET tax_id = NULL, name = NULL, state_registration = NULL,
    ie_indicator = 9, email = NULL, street = NULL, number = NULL, complement = NULL,
    district = NULL, city_ibge_code = NULL, city_name = NULL, state = NULL, postal_code = NULL,
    anonymized_at = now(), updated_at = now()
  WHERE org_id = p_org_id AND id = p_id AND anonymized_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

CREATE FUNCTION public.save_unit_nfe_settings(p_org_id text, p_unit_id text, p_enabled boolean,
  p_environment text, p_series integer, p_next_number integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.units
    WHERE org_id = p_org_id AND id = p_unit_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'unit_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF p_enabled AND NOT EXISTS (SELECT 1 FROM public.unit_nfce_settings
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND certificate_secret_id IS NOT NULL
      AND state_registration IS NOT NULL) THEN
    RAISE EXCEPTION 'nfce_not_configured' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.nfe_documents
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND environment = p_environment
      AND series = p_series AND number >= p_next_number) THEN
    RAISE EXCEPTION 'number_already_used' USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.unit_nfe_settings AS s (org_id, unit_id, enabled, environment, series,
    next_number)
  VALUES (p_org_id, p_unit_id, p_enabled, p_environment, p_series, p_next_number)
  ON CONFLICT (org_id, unit_id) DO UPDATE SET
    enabled = excluded.enabled,
    environment = excluded.environment,
    series = excluded.series,
    next_number = excluded.next_number,
    updated_at = now();
END;
$$;

-- Turns the SVC contingency on (p_type 'svc-an' or 'svc-rs', with a reason)
-- or off (p_type NULL or empty).
CREATE FUNCTION public.set_nfe_contingency(p_org_id text, p_unit_id text, p_type text,
  p_reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_type text := nullif(p_type, '');
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.unit_nfe_settings SET
    contingency = v_type,
    contingency_reason = CASE WHEN v_type IS NULL THEN NULL ELSE btrim(p_reason) END,
    contingency_since = CASE WHEN v_type IS NULL THEN NULL ELSE now() END,
    updated_at = now()
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'nfe_not_configured' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

-- Called as the user: checks who may issue, reserves the number (or reuses
-- the rejected one of the same order and purpose) and returns everything the
-- invoice needs. p_returns_document_id issues the return of that sale.
CREATE FUNCTION public.nfe_reserve(p_org_id text, p_order_id text, p_recipient_id text,
  p_returns_document_id text)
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
    WHERE org_id = p_org_id AND id = p_returns_document_id AND order_id = p_order_id;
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

  SELECT * INTO v_document FROM public.nfe_documents
  WHERE org_id = p_org_id AND order_id = p_order_id AND status IN ('pending', 'authorized')
    AND purpose = v_purpose AND returns_id IS NOT DISTINCT FROM v_returned.id;
  IF FOUND AND v_document.status = 'authorized' THEN
    RAISE EXCEPTION 'already_issued' USING ERRCODE = '23505';
  END IF;

  IF v_document.id IS NOT NULL THEN
    UPDATE public.nfe_documents SET recipient_id = v_recipient.id, recipient = v_snapshot,
      updated_at = now()
    WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
  ELSE
    SELECT * INTO v_document FROM public.nfe_documents
    WHERE org_id = p_org_id AND order_id = p_order_id AND status = 'rejected'
      AND purpose = v_purpose AND returns_id IS NOT DISTINCT FROM v_returned.id
      AND environment = v_nfe.environment
    ORDER BY created_at DESC LIMIT 1;
    IF v_document.id IS NOT NULL THEN
      UPDATE public.nfe_documents SET status = 'pending', recipient_id = v_recipient.id,
        recipient = v_snapshot, access_key = NULL, xml = NULL, status_code = NULL,
        status_message = NULL, updated_at = now()
      WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
    ELSE
      INSERT INTO public.nfe_documents (org_id, unit_id, order_id, recipient_id, recipient,
        purpose, returns_id, environment, series, number, created_by)
      VALUES (p_org_id, v_order.unit_id, p_order_id, v_recipient.id, v_snapshot, v_purpose,
        v_returned.id, v_nfe.environment, v_nfe.series, v_nfe.next_number,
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

-- Service role: records the signed invoice before it is sent.
CREATE FUNCTION public.nfe_record_attempt(p_org_id text, p_document_id text, p_access_key text,
  p_xml text, p_total_cents bigint, p_emission_type smallint)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.nfe_documents SET access_key = p_access_key, xml = p_xml,
    total_cents = p_total_cents, emission_type = p_emission_type, updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'pending'
$$;

-- Service role: stores the SEFAZ answer.
CREATE FUNCTION public.nfe_finish(p_org_id text, p_document_id text, p_status text,
  p_code integer, p_message text, p_protocol text, p_authorized_at timestamptz, p_xml text,
  p_danfe_html text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_status NOT IN ('authorized', 'rejected', 'denied') THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;
  UPDATE public.nfe_documents SET status = p_status, status_code = p_code,
    status_message = p_message, protocol = p_protocol, authorized_at = p_authorized_at,
    xml = coalesce(p_xml, xml), danfe_html = p_danfe_html, updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_pending' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

-- Called as the user: checks who may send an event (cancellation or CC-e) and
-- returns what it needs, including the next CC-e sequence.
CREATE FUNCTION public.nfe_begin_event(p_org_id text, p_document_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_document public.nfe_documents;
  v_next smallint;
BEGIN
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_document FROM public.nfe_documents
  WHERE org_id = p_org_id AND id = p_document_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.can_access_unit(p_org_id, v_document.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF v_document.status <> 'authorized' THEN
    RAISE EXCEPTION 'document_not_authorized' USING ERRCODE = 'P0001';
  END IF;
  SELECT coalesce(max(sequence), 0) + 1 INTO v_next FROM public.nfe_events
  WHERE org_id = p_org_id AND document_id = p_document_id;
  RETURN jsonb_build_object('documentId', v_document.id, 'unitId', v_document.unit_id,
    'environment', v_document.environment, 'accessKey', v_document.access_key,
    'protocol', v_document.protocol, 'nextSequence', v_next,
    'state', (SELECT u.address ->> 'state' FROM public.units u
      WHERE u.org_id = p_org_id AND u.id = v_document.unit_id));
END;
$$;

-- Service role: stores a registered correction letter.
CREATE FUNCTION public.nfe_finish_correction(p_org_id text, p_document_id text,
  p_sequence smallint, p_correction text, p_protocol text, p_xml text, p_created_by text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.nfe_events (org_id, document_id, unit_id, sequence, correction, protocol,
    xml, created_by)
  SELECT p_org_id, d.id, d.unit_id, p_sequence, btrim(p_correction), p_protocol, p_xml,
    p_created_by
  FROM public.nfe_documents d
  WHERE d.org_id = p_org_id AND d.id = p_document_id AND d.status = 'authorized'
$$;

-- Service role: stores a registered cancellation.
CREATE FUNCTION public.nfe_finish_cancel(p_org_id text, p_document_id text, p_reason text,
  p_protocol text, p_xml text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.nfe_documents SET status = 'cancelled', cancel_reason = p_reason,
    cancel_protocol = p_protocol, cancel_xml = p_xml, cancelled_at = now(), updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'authorized';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_authorized' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

CREATE FUNCTION public.nfe_begin_void(p_org_id text, p_unit_id text, p_series integer,
  p_first_number integer, p_last_number integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_nfe public.unit_nfe_settings;
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_nfe FROM public.unit_nfe_settings
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.unit_nfce_settings
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND certificate_secret_id IS NOT NULL) THEN
    RAISE EXCEPTION 'nfe_not_configured' USING ERRCODE = 'P0001';
  END IF;
  IF v_nfe.contingency IS NOT NULL THEN
    RAISE EXCEPTION 'contingency_active' USING ERRCODE = 'P0001';
  END IF;
  IF p_first_number < 1 OR p_last_number < p_first_number THEN
    RAISE EXCEPTION 'invalid_range' USING ERRCODE = '22023';
  END IF;
  IF p_series = v_nfe.series AND p_last_number >= v_nfe.next_number THEN
    RAISE EXCEPTION 'number_not_reached' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.nfe_documents
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND environment = v_nfe.environment
      AND series = p_series AND number BETWEEN p_first_number AND p_last_number
      AND status IN ('pending', 'authorized', 'cancelled', 'denied')) THEN
    RAISE EXCEPTION 'number_in_use' USING ERRCODE = '23505';
  END IF;
  RETURN jsonb_build_object(
    'environment', v_nfe.environment,
    'state', (SELECT u.address ->> 'state' FROM public.units u
      WHERE u.org_id = p_org_id AND u.id = p_unit_id),
    'cnpj', (SELECT regexp_replace(coalesce(u.fiscal ->> 'taxId', ''), '\D', '', 'g')
      FROM public.units u WHERE u.org_id = p_org_id AND u.id = p_unit_id));
END;
$$;

CREATE FUNCTION public.nfe_finish_void(p_org_id text, p_unit_id text, p_environment text,
  p_series integer, p_first_number integer, p_last_number integer, p_reason text,
  p_protocol text, p_xml text, p_created_by text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.fiscal_number_voids (org_id, unit_id, model, environment, series,
    first_number, last_number, reason, protocol, xml, created_by)
  VALUES (p_org_id, p_unit_id, 55, p_environment, p_series, p_first_number, p_last_number,
    btrim(p_reason), p_protocol, p_xml, p_created_by)
$$;

REVOKE ALL ON FUNCTION public.save_fiscal_recipient(text, text, text, text, text, smallint, text,
  text, text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_fiscal_recipient(text, text, text, text, text, smallint,
  text, text, text, text, text, text, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.anonymize_fiscal_recipient(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.anonymize_fiscal_recipient(text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.save_unit_nfe_settings(text, text, boolean, text, integer, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_unit_nfe_settings(text, text, boolean, text, integer,
  integer) TO authenticated;
REVOKE ALL ON FUNCTION public.set_nfe_contingency(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_nfe_contingency(text, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.nfe_reserve(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfe_reserve(text, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.nfe_begin_event(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfe_begin_event(text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.nfe_begin_void(text, text, integer, integer, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfe_begin_void(text, text, integer, integer, integer)
  TO authenticated;

REVOKE ALL ON FUNCTION public.nfe_record_attempt(text, text, text, text, bigint, smallint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfe_record_attempt(text, text, text, text, bigint, smallint)
  TO service_role;
REVOKE ALL ON FUNCTION public.nfe_finish(text, text, text, integer, text, text, timestamptz,
  text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfe_finish(text, text, text, integer, text, text, timestamptz,
  text, text) TO service_role;
REVOKE ALL ON FUNCTION public.nfe_finish_correction(text, text, smallint, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfe_finish_correction(text, text, smallint, text, text, text,
  text) TO service_role;
REVOKE ALL ON FUNCTION public.nfe_finish_cancel(text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfe_finish_cancel(text, text, text, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.nfe_finish_void(text, text, text, integer, integer, integer, text,
  text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfe_finish_void(text, text, text, integer, integer, integer,
  text, text, text, text) TO service_role;
