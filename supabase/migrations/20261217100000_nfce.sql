-- NFC-e (model 65): a unit issues the consumer invoice of a closed order's
-- products through the `nfce` Edge Function, which builds, signs and sends it
-- to the state's SEFAZ.
--
-- unit_nfce_settings holds the unit's fiscal setup. Secrets (A1 certificate,
-- its password and the CSC) live in Vault; the row keeps only their ids, and
-- only the service role reads them back.
--
-- fiscal_documents keeps every attempt and the legal XML. A rejected attempt
-- keeps its number, and the next attempt for the same order reuses it, so
-- rejections leave no gaps in the numbering. A pending attempt that never got
-- an answer is reconciled by the function (protocol query) before retrying.

ALTER TABLE public.catalog_items
  ADD COLUMN ncm text,
  ADD COLUMN cest text,
  ADD CONSTRAINT catalog_items_ncm_format CHECK (ncm IS NULL OR ncm ~ '^[0-9]{8}$'),
  ADD CONSTRAINT catalog_items_cest_format CHECK (cest IS NULL OR cest ~ '^[0-9]{7}$');

CREATE TABLE public.unit_nfce_settings (
  org_id text NOT NULL,
  unit_id text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  environment text NOT NULL DEFAULT 'homologation',
  state_registration text,
  city_ibge_code text,
  series integer NOT NULL DEFAULT 1,
  next_number integer NOT NULL DEFAULT 1,
  csc_id text,
  csc_secret_id uuid,
  certificate_secret_id uuid,
  certificate_password_secret_id uuid,
  certificate_cnpj text,
  certificate_not_after timestamptz,
  default_cfop text NOT NULL DEFAULT '5102',
  default_csosn text NOT NULL DEFAULT '102',
  default_pis_cofins_cst text NOT NULL DEFAULT '49',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unit_nfce_settings_pkey PRIMARY KEY (org_id, unit_id),
  CONSTRAINT unit_nfce_settings_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE CASCADE,
  CONSTRAINT unit_nfce_settings_environment_check
    CHECK (environment IN ('homologation', 'production')),
  CONSTRAINT unit_nfce_settings_state_registration_format
    CHECK (state_registration IS NULL OR state_registration ~ '^[0-9]{2,14}$'),
  CONSTRAINT unit_nfce_settings_city_format
    CHECK (city_ibge_code IS NULL OR city_ibge_code ~ '^[0-9]{7}$'),
  CONSTRAINT unit_nfce_settings_series_range CHECK (series BETWEEN 0 AND 999),
  CONSTRAINT unit_nfce_settings_next_number_range CHECK (next_number BETWEEN 1 AND 999999999),
  CONSTRAINT unit_nfce_settings_cfop_format CHECK (default_cfop ~ '^[0-9]{4}$'),
  CONSTRAINT unit_nfce_settings_csosn_check
    CHECK (default_csosn IN ('102', '103', '300', '400')),
  CONSTRAINT unit_nfce_settings_cst_format CHECK (default_pis_cofins_cst ~ '^[0-9]{2}$'),
  CONSTRAINT unit_nfce_settings_enabled_complete CHECK (NOT enabled OR (
    state_registration IS NOT NULL AND city_ibge_code IS NOT NULL
    AND certificate_secret_id IS NOT NULL AND certificate_password_secret_id IS NOT NULL))
);

ALTER TABLE public.unit_nfce_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unit_nfce_settings FORCE ROW LEVEL SECURITY;
GRANT SELECT (org_id, unit_id, enabled, environment, state_registration, city_ibge_code,
  series, next_number, csc_id, certificate_cnpj, certificate_not_after, default_cfop,
  default_csosn, default_pis_cofins_cst, created_at, updated_at)
  ON public.unit_nfce_settings TO authenticated;
CREATE POLICY "unit_nfce_settings: members read" ON public.unit_nfce_settings
  FOR SELECT TO authenticated
  USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

CREATE TABLE public.fiscal_documents (
  org_id text NOT NULL,
  id text NOT NULL DEFAULT gen_random_uuid()::text,
  unit_id text NOT NULL,
  order_id text NOT NULL,
  model smallint NOT NULL DEFAULT 65,
  environment text NOT NULL,
  series integer NOT NULL,
  number integer NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  access_key text,
  buyer_tax_id text,
  total_cents bigint,
  status_code integer,
  status_message text,
  protocol text,
  authorized_at timestamptz,
  xml text,
  danfe_html text,
  cancel_reason text,
  cancel_protocol text,
  cancelled_at timestamptz,
  cancel_xml text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fiscal_documents_pkey PRIMARY KEY (org_id, id),
  CONSTRAINT fiscal_documents_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE RESTRICT,
  CONSTRAINT fiscal_documents_order_fk FOREIGN KEY (org_id, order_id)
    REFERENCES public.orders (org_id, id) ON DELETE RESTRICT,
  CONSTRAINT fiscal_documents_model_check CHECK (model = 65),
  CONSTRAINT fiscal_documents_environment_check
    CHECK (environment IN ('homologation', 'production')),
  CONSTRAINT fiscal_documents_status_check
    CHECK (status IN ('pending', 'authorized', 'rejected', 'denied', 'cancelled')),
  CONSTRAINT fiscal_documents_access_key_format
    CHECK (access_key IS NULL OR access_key ~ '^[0-9]{44}$'),
  CONSTRAINT fiscal_documents_buyer_format
    CHECK (buyer_tax_id IS NULL OR buyer_tax_id ~ '^([0-9]{11}|[0-9]{14})$'),
  CONSTRAINT fiscal_documents_authorized_shape CHECK (status NOT IN ('authorized', 'cancelled')
    OR (access_key IS NOT NULL AND protocol IS NOT NULL AND xml IS NOT NULL)),
  CONSTRAINT fiscal_documents_cancelled_shape
    CHECK (status <> 'cancelled' OR (cancel_protocol IS NOT NULL AND cancelled_at IS NOT NULL)),
  CONSTRAINT fiscal_documents_number_unique UNIQUE (org_id, unit_id, environment, series, number)
);

CREATE UNIQUE INDEX fiscal_documents_access_key_unique ON public.fiscal_documents (access_key);
CREATE UNIQUE INDEX fiscal_documents_one_live_per_order ON public.fiscal_documents (org_id, order_id)
  WHERE status IN ('pending', 'authorized');
CREATE INDEX fiscal_documents_order ON public.fiscal_documents (org_id, order_id);

ALTER TABLE public.fiscal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_documents FORCE ROW LEVEL SECURITY;
GRANT SELECT ON public.fiscal_documents TO authenticated;
CREATE POLICY "fiscal_documents: members read" ON public.fiscal_documents
  FOR SELECT TO authenticated
  USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

CREATE FUNCTION private.replace_secret(p_id uuid, p_value text, p_name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_existing uuid;
BEGIN
  IF p_id IS NULL THEN
    SELECT id INTO v_existing FROM vault.secrets WHERE name = p_name;
    IF v_existing IS NULL THEN
      RETURN vault.create_secret(p_value, p_name);
    END IF;
    p_id := v_existing;
  END IF;
  PERFORM vault.update_secret(p_id, p_value);
  RETURN p_id;
END;
$$;

CREATE FUNCTION private.secret(p_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE id = p_id
$$;

-- The unit's setup, written by whoever manages the unit. p_csc_secret NULL
-- keeps the stored CSC. Enabling requires a certificate (uploaded through the
-- Edge Function) and the complete setup; the CHECK enforces it.
CREATE FUNCTION public.save_unit_nfce_settings(
  p_org_id text, p_unit_id text, p_enabled boolean, p_environment text,
  p_state_registration text, p_city_ibge_code text, p_series integer, p_next_number integer,
  p_csc_id text, p_csc_secret text, p_default_cfop text, p_default_csosn text,
  p_default_pis_cofins_cst text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND environment = p_environment
      AND series = p_series AND number >= p_next_number) THEN
    RAISE EXCEPTION 'number_already_used' USING ERRCODE = '23505';
  END IF;

  UPDATE public.unit_nfce_settings SET
    enabled = p_enabled,
    environment = p_environment,
    state_registration = nullif(regexp_replace(coalesce(p_state_registration, ''), '\D', '', 'g'), ''),
    city_ibge_code = nullif(btrim(p_city_ibge_code), ''),
    series = p_series,
    next_number = p_next_number,
    csc_id = nullif(btrim(p_csc_id), ''),
    csc_secret_id = CASE WHEN nullif(btrim(p_csc_secret), '') IS NULL THEN v_settings.csc_secret_id
      ELSE private.replace_secret(v_settings.csc_secret_id, btrim(p_csc_secret),
        'nfce-csc:' || p_org_id || ':' || p_unit_id) END,
    default_cfop = p_default_cfop,
    default_csosn = p_default_csosn,
    default_pis_cofins_cst = p_default_pis_cofins_cst,
    updated_at = now()
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
END;
$$;

-- Called by the Edge Function as the user before it stores a certificate.
CREATE FUNCTION public.nfce_can_configure(p_org_id text, p_unit_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.can(p_org_id, 'canManageOperators') AND private.can_access_unit(p_org_id, p_unit_id)
    AND EXISTS (SELECT 1 FROM public.units
      WHERE org_id = p_org_id AND id = p_unit_id AND archived_at IS NULL)
$$;

-- Service role: stores the A1 certificate (base64 PKCS#12) the function validated.
CREATE FUNCTION public.nfce_store_certificate(p_org_id text, p_unit_id text, p_pfx_base64 text,
  p_password text, p_cnpj text, p_not_after timestamptz)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_settings public.unit_nfce_settings;
  v_name text := p_org_id || ':' || p_unit_id;
BEGIN
  INSERT INTO public.unit_nfce_settings (org_id, unit_id) VALUES (p_org_id, p_unit_id)
  ON CONFLICT DO NOTHING;
  SELECT * INTO v_settings FROM public.unit_nfce_settings
  WHERE org_id = p_org_id AND unit_id = p_unit_id FOR UPDATE;
  UPDATE public.unit_nfce_settings SET
    certificate_secret_id = private.replace_secret(v_settings.certificate_secret_id,
      p_pfx_base64, 'nfce-certificate:' || v_name),
    certificate_password_secret_id = private.replace_secret(
      v_settings.certificate_password_secret_id, p_password, 'nfce-certificate-password:' || v_name),
    certificate_cnpj = p_cnpj,
    certificate_not_after = p_not_after,
    updated_at = now()
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
END;
$$;

-- Called as the user: checks who may issue, then reserves the number (or
-- reuses the order's rejected one) and returns everything the invoice needs.
CREATE FUNCTION public.nfce_reserve(p_org_id text, p_order_id text, p_buyer_tax_id text)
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
      'cest', coalesce(ci.cest, p.cest)) ORDER BY i.ordinality), '[]'::jsonb)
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
  WHERE org_id = p_org_id AND order_id = p_order_id AND status IN ('pending', 'authorized');
  IF FOUND AND v_document.status = 'authorized' THEN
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
      'defaultPisCofinsCst', v_settings.default_pis_cofins_cst),
    'order', jsonb_build_object(
      'id', v_order.id,
      'closedAt', v_order.closed_at,
      'paymentMethod', v_order.payment_method,
      'discountCents', v_order.discount_cents,
      'subtotalCents', v_order.subtotal_cents,
      'items', v_items));
END;
$$;

-- Service role: the unit's secrets, for signing and mTLS.
CREATE FUNCTION public.nfce_secrets(p_org_id text, p_unit_id text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'certificate', private.secret(s.certificate_secret_id),
    'password', private.secret(s.certificate_password_secret_id),
    'csc', private.secret(s.csc_secret_id))
  FROM public.unit_nfce_settings s
  WHERE s.org_id = p_org_id AND s.unit_id = p_unit_id
$$;

-- Service role: records the signed attempt before it is sent.
CREATE FUNCTION public.nfce_record_attempt(p_org_id text, p_document_id text, p_access_key text,
  p_xml text, p_total_cents bigint)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.fiscal_documents SET access_key = p_access_key, xml = p_xml,
    total_cents = p_total_cents, updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'pending'
$$;

-- Service role: stores SEFAZ's answer. A rejection frees the attempt for retry.
CREATE FUNCTION public.nfce_finish(p_org_id text, p_document_id text, p_status text,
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
    danfe_html = p_danfe_html,
    access_key = CASE WHEN p_status = 'rejected' THEN NULL ELSE access_key END,
    updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_pending' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

-- Called as the user: checks who may cancel and returns what the event needs.
CREATE FUNCTION public.nfce_begin_cancel(p_org_id text, p_document_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_document public.fiscal_documents;
BEGIN
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_document FROM public.fiscal_documents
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
  RETURN jsonb_build_object('documentId', v_document.id, 'unitId', v_document.unit_id,
    'environment', v_document.environment, 'accessKey', v_document.access_key,
    'protocol', v_document.protocol,
    'state', (SELECT u.address ->> 'state' FROM public.units u
      WHERE u.org_id = p_org_id AND u.id = v_document.unit_id));
END;
$$;

-- Service role: stores a registered cancellation.
CREATE FUNCTION public.nfce_finish_cancel(p_org_id text, p_document_id text, p_reason text,
  p_protocol text, p_xml text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.fiscal_documents SET status = 'cancelled', cancel_reason = p_reason,
    cancel_protocol = p_protocol, cancel_xml = p_xml, cancelled_at = now(), updated_at = now()
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'authorized';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_authorized' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.replace_secret(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.secret(uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.save_unit_nfce_settings(text, text, boolean, text, text, text,
  integer, integer, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_unit_nfce_settings(text, text, boolean, text, text, text,
  integer, integer, text, text, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.nfce_can_configure(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfce_can_configure(text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.nfce_reserve(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfce_reserve(text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.nfce_begin_cancel(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfce_begin_cancel(text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.nfce_store_certificate(text, text, text, text, text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfce_store_certificate(text, text, text, text, text, timestamptz)
  TO service_role;
REVOKE ALL ON FUNCTION public.nfce_secrets(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfce_secrets(text, text) TO service_role;
REVOKE ALL ON FUNCTION public.nfce_record_attempt(text, text, text, text, bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfce_record_attempt(text, text, text, text, bigint) TO service_role;
REVOKE ALL ON FUNCTION public.nfce_finish(text, text, text, integer, text, text, timestamptz, text,
  text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfce_finish(text, text, text, integer, text, text, timestamptz,
  text, text) TO service_role;
REVOKE ALL ON FUNCTION public.nfce_finish_cancel(text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfce_finish_cancel(text, text, text, text, text) TO service_role;
