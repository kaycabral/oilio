-- NFS-e Padrão Nacional: a unit issues the service invoice of a closed
-- order's services through the `nfse` Edge Function, which builds and signs
-- the DPS and sends it to the Sefin Nacional. The A1 certificate is the one
-- the unit already stored for NFC-e (unit_nfce_settings).
--
-- catalog_items.fiscal gains the service codes: service {nationalCode
-- (cTribNac), nbs, municipalCode}; ibsCbs {cst, classification} is shared
-- with products.
--
-- nfse_documents keeps every attempt. A rejected attempt keeps its DPS
-- number and the next attempt for the same order reuses it. A replacement is
-- a new document pointing at the one it replaces; when issued, the replaced
-- one becomes 'replaced'.

ALTER TABLE public.catalog_items
  ADD CONSTRAINT catalog_items_fiscal_service_shape CHECK (fiscal IS NULL OR (
    (fiscal #>> '{service,nationalCode}' IS NULL
      OR fiscal #>> '{service,nationalCode}' ~ '^[0-9]{6}$')
    AND (fiscal #>> '{service,nbs}' IS NULL OR fiscal #>> '{service,nbs}' ~ '^[0-9]{9}$')
    AND (fiscal #>> '{service,municipalCode}' IS NULL
      OR fiscal #>> '{service,municipalCode}' ~ '^[0-9A-Za-z]{1,20}$')));

CREATE TABLE public.unit_nfse_settings (
  org_id text NOT NULL,
  unit_id text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  environment text NOT NULL DEFAULT 'homologation',
  municipal_registration text,
  city_ibge_code text,
  series integer NOT NULL DEFAULT 1,
  next_number integer NOT NULL DEFAULT 1,
  default_national_code text,
  default_nbs text,
  iss_rate numeric(5, 2) NOT NULL DEFAULT 0,
  simples_tax_rate numeric(5, 2),
  special_regime smallint NOT NULL DEFAULT 0,
  ibs_cbs boolean NOT NULL DEFAULT false,
  operation_code text NOT NULL DEFAULT '100301',
  default_ibs_cbs_cst text NOT NULL DEFAULT '000',
  default_ibs_cbs_classification text NOT NULL DEFAULT '000001',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unit_nfse_settings_pkey PRIMARY KEY (org_id, unit_id),
  CONSTRAINT unit_nfse_settings_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE CASCADE,
  CONSTRAINT unit_nfse_settings_environment_check
    CHECK (environment IN ('homologation', 'production')),
  CONSTRAINT unit_nfse_settings_registration_format
    CHECK (municipal_registration IS NULL OR municipal_registration ~ '^[0-9A-Za-z]{1,15}$'),
  CONSTRAINT unit_nfse_settings_city_format
    CHECK (city_ibge_code IS NULL OR city_ibge_code ~ '^[0-9]{7}$'),
  CONSTRAINT unit_nfse_settings_series_range CHECK (series BETWEEN 1 AND 99999),
  CONSTRAINT unit_nfse_settings_next_number_range CHECK (next_number BETWEEN 1 AND 999999999),
  CONSTRAINT unit_nfse_settings_national_code_format
    CHECK (default_national_code IS NULL OR default_national_code ~ '^[0-9]{6}$'),
  CONSTRAINT unit_nfse_settings_nbs_format CHECK (default_nbs IS NULL OR default_nbs ~ '^[0-9]{9}$'),
  CONSTRAINT unit_nfse_settings_rates_range CHECK (iss_rate BETWEEN 0 AND 5
    AND (simples_tax_rate IS NULL OR simples_tax_rate BETWEEN 0 AND 100)),
  CONSTRAINT unit_nfse_settings_special_regime_check
    CHECK (special_regime IN (0, 1, 2, 3, 4, 5, 6, 9)),
  CONSTRAINT unit_nfse_settings_ibs_cbs_format CHECK (operation_code ~ '^[0-9]{6}$'
    AND default_ibs_cbs_cst ~ '^[0-9]{3}$' AND default_ibs_cbs_classification ~ '^[0-9]{6}$'),
  CONSTRAINT unit_nfse_settings_enabled_complete
    CHECK (NOT enabled OR (city_ibge_code IS NOT NULL AND default_national_code IS NOT NULL))
);

ALTER TABLE public.unit_nfse_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unit_nfse_settings FORCE ROW LEVEL SECURITY;
GRANT SELECT ON public.unit_nfse_settings TO authenticated;
CREATE POLICY "unit_nfse_settings: members read" ON public.unit_nfse_settings
  FOR SELECT TO authenticated
  USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

CREATE TABLE public.nfse_documents (
  org_id text NOT NULL,
  id text NOT NULL DEFAULT gen_random_uuid()::text,
  unit_id text NOT NULL,
  order_id text NOT NULL,
  environment text NOT NULL,
  series integer NOT NULL,
  number integer NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  dps_id text,
  access_key text,
  customer_tax_id text,
  amount_cents bigint,
  status_message text,
  issued_at timestamptz,
  xml text,
  danfse_url text,
  replaces_id text,
  cancel_reason text,
  cancelled_at timestamptz,
  cancel_xml text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nfse_documents_pkey PRIMARY KEY (org_id, id),
  CONSTRAINT nfse_documents_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE RESTRICT,
  CONSTRAINT nfse_documents_order_fk FOREIGN KEY (org_id, order_id)
    REFERENCES public.orders (org_id, id) ON DELETE RESTRICT,
  CONSTRAINT nfse_documents_replaces_fk FOREIGN KEY (org_id, replaces_id)
    REFERENCES public.nfse_documents (org_id, id) ON DELETE RESTRICT,
  CONSTRAINT nfse_documents_environment_check
    CHECK (environment IN ('homologation', 'production')),
  CONSTRAINT nfse_documents_status_check
    CHECK (status IN ('pending', 'issued', 'rejected', 'cancelled', 'replaced')),
  CONSTRAINT nfse_documents_access_key_format
    CHECK (access_key IS NULL OR access_key ~ '^[0-9A-Z]{50}$'),
  CONSTRAINT nfse_documents_customer_format
    CHECK (customer_tax_id IS NULL OR customer_tax_id ~ '^([0-9]{11}|[0-9]{14})$'),
  CONSTRAINT nfse_documents_issued_shape CHECK (status NOT IN ('issued', 'cancelled', 'replaced')
    OR (access_key IS NOT NULL AND xml IS NOT NULL AND issued_at IS NOT NULL)),
  CONSTRAINT nfse_documents_cancelled_shape
    CHECK (status <> 'cancelled' OR cancelled_at IS NOT NULL),
  CONSTRAINT nfse_documents_number_unique UNIQUE (org_id, unit_id, environment, series, number)
);

CREATE UNIQUE INDEX nfse_documents_access_key_unique ON public.nfse_documents (access_key);
CREATE UNIQUE INDEX nfse_documents_one_live_per_order ON public.nfse_documents (org_id, order_id)
  WHERE status IN ('pending', 'issued') AND replaces_id IS NULL;
CREATE UNIQUE INDEX nfse_documents_one_live_replacement ON public.nfse_documents (org_id, replaces_id)
  WHERE status IN ('pending', 'issued');
CREATE INDEX nfse_documents_order ON public.nfse_documents (org_id, order_id);

ALTER TABLE public.nfse_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nfse_documents FORCE ROW LEVEL SECURITY;
GRANT SELECT (org_id, id, unit_id, order_id, environment, series, number, status, dps_id,
  access_key, customer_tax_id, amount_cents, status_message, issued_at, danfse_url, replaces_id,
  cancel_reason, cancelled_at, created_by, created_at, updated_at)
  ON public.nfse_documents TO authenticated;
CREATE POLICY "nfse_documents: members read" ON public.nfse_documents
  FOR SELECT TO authenticated
  USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

CREATE FUNCTION public.save_unit_nfse_settings(
  p_org_id text, p_unit_id text, p_enabled boolean, p_environment text,
  p_municipal_registration text, p_city_ibge_code text, p_series integer, p_next_number integer,
  p_default_national_code text, p_default_nbs text, p_iss_rate numeric,
  p_special_regime smallint, p_ibs_cbs boolean, p_operation_code text,
  p_default_ibs_cbs_cst text, p_default_ibs_cbs_classification text,
  p_simples_tax_rate numeric DEFAULT NULL)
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
  IF EXISTS (SELECT 1 FROM public.nfse_documents
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND environment = p_environment
      AND series = p_series AND number >= p_next_number) THEN
    RAISE EXCEPTION 'number_already_used' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.unit_nfse_settings AS s (org_id, unit_id, enabled, environment,
    municipal_registration, city_ibge_code, series, next_number, default_national_code,
    default_nbs, iss_rate, simples_tax_rate, special_regime, ibs_cbs, operation_code,
    default_ibs_cbs_cst, default_ibs_cbs_classification)
  VALUES (p_org_id, p_unit_id, p_enabled, p_environment,
    nullif(btrim(coalesce(p_municipal_registration, '')), ''),
    nullif(btrim(coalesce(p_city_ibge_code, '')), ''), p_series, p_next_number,
    nullif(btrim(coalesce(p_default_national_code, '')), ''),
    nullif(btrim(coalesce(p_default_nbs, '')), ''), p_iss_rate, p_simples_tax_rate,
    p_special_regime, p_ibs_cbs, p_operation_code, p_default_ibs_cbs_cst,
    p_default_ibs_cbs_classification)
  ON CONFLICT (org_id, unit_id) DO UPDATE SET
    enabled = excluded.enabled,
    environment = excluded.environment,
    municipal_registration = excluded.municipal_registration,
    city_ibge_code = excluded.city_ibge_code,
    series = excluded.series,
    next_number = excluded.next_number,
    default_national_code = excluded.default_national_code,
    default_nbs = excluded.default_nbs,
    iss_rate = excluded.iss_rate,
    simples_tax_rate = excluded.simples_tax_rate,
    special_regime = excluded.special_regime,
    ibs_cbs = excluded.ibs_cbs,
    operation_code = excluded.operation_code,
    default_ibs_cbs_cst = excluded.default_ibs_cbs_cst,
    default_ibs_cbs_classification = excluded.default_ibs_cbs_classification,
    updated_at = now();
END;
$$;

-- Called as the user: checks who may issue, reserves the DPS number (or
-- reuses the order's rejected one) and returns everything the DPS needs.
-- p_replaces_document_id issues a replacement of that issued NFS-e.
CREATE FUNCTION public.nfse_reserve(p_org_id text, p_order_id text, p_customer_tax_id text,
  p_replaces_document_id text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_order public.orders;
  v_unit public.units;
  v_settings public.unit_nfse_settings;
  v_document public.nfse_documents;
  v_replaced public.nfse_documents;
  v_customer text := nullif(regexp_replace(coalesce(p_customer_tax_id, ''), '\D', '', 'g'), '');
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
        xml = NULL, status_message = NULL, updated_at = now()
      WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
    ELSE
      INSERT INTO public.nfse_documents (org_id, unit_id, order_id, environment, series, number,
        customer_tax_id, replaces_id, created_by)
      VALUES (p_org_id, v_order.unit_id, p_order_id, v_settings.environment, v_settings.series,
        v_settings.next_number, v_customer, v_replaced.id, private.current_uid())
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

-- Service role: records the signed DPS before it is sent.
CREATE FUNCTION public.nfse_record_attempt(p_org_id text, p_document_id text, p_dps_id text,
  p_xml text, p_amount_cents bigint)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.nfse_documents SET dps_id = p_dps_id, xml = p_xml, amount_cents = p_amount_cents,
    updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'pending'
$$;

-- Service role: stores the Sefin answer. An issued replacement marks the
-- NFS-e it replaces.
CREATE FUNCTION public.nfse_finish(p_org_id text, p_document_id text, p_status text,
  p_message text, p_access_key text, p_xml text, p_danfse_url text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_document public.nfse_documents;
BEGIN
  IF p_status NOT IN ('issued', 'rejected') THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;
  UPDATE public.nfse_documents SET
    status = p_status,
    status_message = p_message,
    access_key = p_access_key,
    xml = coalesce(p_xml, xml),
    danfse_url = p_danfse_url,
    issued_at = CASE WHEN p_status = 'issued' THEN now() END,
    updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'pending'
  RETURNING * INTO v_document;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_pending' USING ERRCODE = 'P0001';
  END IF;
  IF p_status = 'issued' AND v_document.replaces_id IS NOT NULL THEN
    UPDATE public.nfse_documents SET status = 'replaced', updated_at = now()
    WHERE org_id = p_org_id AND id = v_document.replaces_id AND status = 'issued';
  END IF;
END;
$$;

-- Called as the user: checks who may cancel and returns what the event needs.
CREATE FUNCTION public.nfse_begin_cancel(p_org_id text, p_document_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_document public.nfse_documents;
BEGIN
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_document FROM public.nfse_documents
  WHERE org_id = p_org_id AND id = p_document_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.can_access_unit(p_org_id, v_document.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF v_document.status <> 'issued' THEN
    RAISE EXCEPTION 'document_not_issued' USING ERRCODE = 'P0001';
  END IF;
  RETURN jsonb_build_object('documentId', v_document.id, 'unitId', v_document.unit_id,
    'environment', v_document.environment, 'accessKey', v_document.access_key,
    'taxId', (SELECT regexp_replace(coalesce(u.fiscal ->> 'taxId', ''), '\D', '', 'g')
      FROM public.units u WHERE u.org_id = p_org_id AND u.id = v_document.unit_id),
    'timezone', (SELECT u.timezone FROM public.units u
      WHERE u.org_id = p_org_id AND u.id = v_document.unit_id));
END;
$$;

-- Service role: stores a registered cancellation.
CREATE FUNCTION public.nfse_finish_cancel(p_org_id text, p_document_id text, p_reason text,
  p_xml text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.nfse_documents SET status = 'cancelled', cancel_reason = p_reason,
    cancel_xml = p_xml, cancelled_at = now(), updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'issued';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_issued' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.save_unit_nfse_settings(text, text, boolean, text, text, text,
  integer, integer, text, text, numeric, smallint, boolean, text, text, text, numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_unit_nfse_settings(text, text, boolean, text, text, text,
  integer, integer, text, text, numeric, smallint, boolean, text, text, text, numeric)
  TO authenticated;
REVOKE ALL ON FUNCTION public.nfse_reserve(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfse_reserve(text, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.nfse_begin_cancel(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfse_begin_cancel(text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.nfse_record_attempt(text, text, text, text, bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfse_record_attempt(text, text, text, text, bigint)
  TO service_role;
REVOKE ALL ON FUNCTION public.nfse_finish(text, text, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfse_finish(text, text, text, text, text, text, text)
  TO service_role;
REVOKE ALL ON FUNCTION public.nfse_finish_cancel(text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfse_finish_cancel(text, text, text, text) TO service_role;
