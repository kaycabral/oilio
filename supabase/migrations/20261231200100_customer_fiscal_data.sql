-- Everything is a customer (#405): the NF-e recipient is a customer of the org,
-- and the fiscal data lives on the customer's profile (users): CPF or CNPJ
-- (with the legal name and the ICMS status) in tax_identity, the address (with
-- the IBGE code of the city, filled from the city name) in address. A company that buys is a customer
-- with a CNPJ.
-- Expand step: fiscal_recipients stays (read-only for the app) and its rows
-- become customers here; nfe_documents points at the customer, and keeps its
-- own snapshot of the recipient as the legal copy.

ALTER TABLE public.fiscal_recipients ADD COLUMN customer_id text;
ALTER TABLE public.fiscal_recipients ADD CONSTRAINT fiscal_recipients_customer_fk
  FOREIGN KEY (org_id, customer_id) REFERENCES public.customers (org_id, id)
  ON DELETE SET NULL (customer_id);

ALTER TABLE public.nfe_documents ALTER COLUMN recipient_id DROP NOT NULL;
ALTER TABLE public.nfe_documents ADD COLUMN customer_id text;
ALTER TABLE public.nfe_documents ADD CONSTRAINT nfe_documents_customer_fk
  FOREIGN KEY (org_id, customer_id) REFERENCES public.customers (org_id, id)
  ON DELETE SET NULL (customer_id);
CREATE INDEX nfe_documents_customer ON public.nfe_documents (org_id, customer_id)
  WHERE customer_id IS NOT NULL;
GRANT SELECT (customer_id) ON public.nfe_documents TO authenticated;

CREATE OR REPLACE FUNCTION private.org_customer_with_tax_id(org text, tax_id text, except_user text)
RETURNS text
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT c.id FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = org AND c.deactivated_at IS NULL AND tax_id IS NOT NULL
    AND u.tax_identity->>'kind' IN ('individual', 'company') AND u.tax_identity->>'taxId' = tax_id
    AND (except_user IS NULL OR c.user_id <> except_user)
  ORDER BY c.created_at LIMIT 1
$$;

-- The tax identity of a customer: CPF (11 digits) or CNPJ (14, with the legal
-- name), plus the ICMS status the NF-e needs (1 contributor with IE, 2 exempt,
-- 9 not a contributor).
CREATE FUNCTION private.customer_tax_identity(p_tax_id text, p_legal_name text,
  p_ie_indicator smallint, p_state_registration text)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
  v_indicator smallint := coalesce(p_ie_indicator, 9);
  v_ie text := nullif(upper(regexp_replace(coalesce(p_state_registration, ''), '[^0-9Pp]', '', 'g')), '');
BEGIN
  IF nullif(p_tax_id, '') IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_tax_id !~ '^([0-9]{11}|[0-9]{14})$' THEN
    RAISE EXCEPTION 'invalid_tax_id' USING ERRCODE = '22023';
  END IF;
  IF v_indicator NOT IN (1, 2, 9) THEN
    RAISE EXCEPTION 'invalid_ie_indicator' USING ERRCODE = '22023';
  END IF;
  IF v_indicator <> 1 THEN
    v_ie := NULL;
  ELSIF v_ie IS NULL OR v_ie !~ '^[0-9P]{2,14}$' THEN
    RAISE EXCEPTION 'invalid_state_registration' USING ERRCODE = '22023';
  END IF;
  IF char_length(p_tax_id) = 14 THEN
    IF char_length(btrim(coalesce(p_legal_name, ''))) < 2 THEN
      RAISE EXCEPTION 'legal_name_required' USING ERRCODE = '22023';
    END IF;
    RETURN jsonb_build_object('kind', 'company', 'taxId', p_tax_id,
      'legalName', left(btrim(p_legal_name), 120), 'tradeName', NULL,
      'ieIndicator', v_indicator, 'stateRegistration', v_ie);
  END IF;
  RETURN jsonb_build_object('kind', 'individual', 'taxId', p_tax_id,
    'ieIndicator', v_indicator, 'stateRegistration', v_ie);
END
$$;

CREATE FUNCTION private.customer_address(p_address jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF p_address IS NULL OR p_address = 'null'::jsonb THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(p_address) <> 'object' THEN
    RAISE EXCEPTION 'invalid_address' USING ERRCODE = '22023';
  END IF;
  IF nullif(p_address ->> 'cityIbgeCode', '') IS NOT NULL
    AND p_address ->> 'cityIbgeCode' !~ '^[0-9]{7}$' THEN
    RAISE EXCEPTION 'invalid_city_ibge_code' USING ERRCODE = '22023';
  END IF;
  RETURN p_address || jsonb_build_object('cityIbgeCode', coalesce(
    nullif(p_address ->> 'cityIbgeCode', ''),
    private.ibge_city_code(p_address ->> 'state', p_address ->> 'city')));
END
$$;

-- The establishment completes the profile of a customer it registered: e-mail,
-- CPF or CNPJ, ICMS status and address. Whoever charges (and issues the NF-e)
-- may complete it too. A customer with an account manages their own profile.
-- A tax id identifies one person or company: within an org it belongs to one
-- customer.
DROP FUNCTION public.update_customer_profile(text, text, text, text, jsonb);
CREATE FUNCTION public.update_customer_profile(
  p_org_id text, p_customer_id text, p_email text, p_tax_id text, p_address jsonb,
  p_legal_name text DEFAULT NULL, p_ie_indicator smallint DEFAULT NULL,
  p_state_registration text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target text;
  target_claimed timestamptz;
BEGIN
  IF NOT (private.can(p_org_id, 'canManageCustomers') OR private.can(p_org_id, 'canCharge')) THEN
    RAISE EXCEPTION 'canManageCustomers required' USING ERRCODE = '42501';
  END IF;

  SELECT c.user_id, u.claimed_at INTO target, target_claimed
  FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = p_org_id AND c.id = p_customer_id AND c.deactivated_at IS NULL;
  IF target IS NULL THEN
    RAISE EXCEPTION 'customer not found' USING ERRCODE = 'P0002';
  END IF;
  IF target_claimed IS NOT NULL THEN
    RAISE EXCEPTION 'customer manages their own profile' USING ERRCODE = '42501';
  END IF;

  IF nullif(p_tax_id, '') IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('customer-tax-id:' || p_org_id || ':' || p_tax_id));
    IF private.org_customer_with_tax_id(p_org_id, p_tax_id, target) IS NOT NULL THEN
      RAISE EXCEPTION 'duplicate key value violates unique constraint "customers_org_tax_id_unique"'
        USING ERRCODE = '23505';
    END IF;
  END IF;

  UPDATE public.users SET
    email = nullif(btrim(p_email), ''),
    tax_identity = private.customer_tax_identity(nullif(p_tax_id, ''), p_legal_name,
      p_ie_indicator, p_state_registration),
    address = private.customer_address(p_address),
    updated_at = now()
  WHERE uid = target;
END
$$;
REVOKE ALL ON FUNCTION public.update_customer_profile(text, text, text, text, jsonb, text, smallint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_customer_profile(text, text, text, text, jsonb, text, smallint, text) TO authenticated;

-- A company customer may have no WhatsApp: an empty mobile is no mobile.
CREATE OR REPLACE FUNCTION public.update_customer(p_org_id text, p_customer_id text, p_name text, p_mobile text, p_birth_date text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target text;
  target_claimed timestamptz;
  v_mobile text := nullif(btrim(p_mobile), '');
BEGIN
  IF NOT private.can(p_org_id, 'canManageCustomers') THEN
    RAISE EXCEPTION 'canManageCustomers required' USING ERRCODE = '42501';
  END IF;

  SELECT c.user_id, u.claimed_at INTO target, target_claimed
  FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = p_org_id AND c.id = p_customer_id AND c.deactivated_at IS NULL;
  IF target IS NULL THEN
    RAISE EXCEPTION 'customer not found' USING ERRCODE = 'P0002';
  END IF;
  IF target_claimed IS NOT NULL THEN
    RAISE EXCEPTION 'customer manages their own profile' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('customer-mobile:' || p_org_id || ':' || coalesce(v_mobile, '')));
  IF v_mobile IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.customers c JOIN public.users u ON u.uid = c.user_id
    WHERE c.org_id = p_org_id AND c.deactivated_at IS NULL AND u.mobile = v_mobile AND c.user_id <> target
  ) THEN
    RAISE EXCEPTION 'duplicate key value violates unique constraint "customers_org_mobile_unique"'
      USING ERRCODE = '23505';
  END IF;

  UPDATE public.users
  SET display_name = btrim(p_name), mobile = v_mobile, birth_date = nullif(btrim(p_birth_date), '')::date, updated_at = now()
  WHERE uid = target;
END
$$;

-- A customer known by its tax id (typically a company buying with its CNPJ),
-- registered at the moment of the NF-e: no WhatsApp needed. The same tax id
-- returns the customer the org already has, completing its profile when the
-- org manages it.
CREATE FUNCTION public.register_fiscal_customer(p_org_id text, p_unit_id text, p_name text,
  p_email text, p_tax_id text, p_address jsonb, p_legal_name text DEFAULT NULL,
  p_ie_indicator smallint DEFAULT NULL, p_state_registration text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_customer text;
  v_user text;
  v_claimed timestamptz;
  v_name text := btrim(coalesce(p_name, ''));
  v_unit text := nullif(p_unit_id, '');
BEGIN
  IF NOT (private.can(p_org_id, 'canManageCustomers') OR private.can(p_org_id, 'canCharge')) THEN
    RAISE EXCEPTION 'canManageCustomers required' USING ERRCODE = '42501';
  END IF;
  IF v_unit IS NOT NULL AND NOT private.can_access_unit(p_org_id, v_unit) THEN
    RAISE EXCEPTION 'unit not accessible' USING ERRCODE = '42501';
  END IF;
  IF nullif(p_tax_id, '') IS NULL THEN
    RAISE EXCEPTION 'invalid_tax_id' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_name) < 2 THEN
    v_name := btrim(coalesce(p_legal_name, ''));
  END IF;
  IF char_length(v_name) < 2 OR char_length(v_name) > 120 THEN
    RAISE EXCEPTION 'invalid_name' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('customer-tax-id:' || p_org_id || ':' || p_tax_id));
  v_customer := private.org_customer_with_tax_id(p_org_id, p_tax_id, NULL);
  IF v_customer IS NOT NULL THEN
    SELECT c.user_id, u.claimed_at INTO v_user, v_claimed
    FROM public.customers c JOIN public.users u ON u.uid = c.user_id
    WHERE c.org_id = p_org_id AND c.id = v_customer;
    IF v_claimed IS NULL THEN
      UPDATE public.users SET
        email = coalesce(nullif(btrim(p_email), ''), email),
        tax_identity = private.customer_tax_identity(p_tax_id, p_legal_name, p_ie_indicator,
          p_state_registration),
        address = coalesce(private.customer_address(p_address), address),
        updated_at = now()
      WHERE uid = v_user;
    END IF;
    RETURN v_customer;
  END IF;

  v_user := gen_random_uuid()::text;
  v_customer := gen_random_uuid()::text;
  INSERT INTO public.users (uid, email, display_name, email_verified, mobile, tax_identity,
    address, completion_completed, created_at, updated_at)
  VALUES (v_user, nullif(btrim(p_email), ''), v_name, false, NULL,
    private.customer_tax_identity(p_tax_id, p_legal_name, p_ie_indicator, p_state_registration),
    private.customer_address(p_address), false, now(), now());
  INSERT INTO public.customers (org_id, id, user_id, home_unit_id, created_at, updated_at)
  VALUES (p_org_id, v_customer, v_user, v_unit, now(), now());
  INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (v_user, p_org_id, now())
  ON CONFLICT DO NOTHING;
  RETURN v_customer;
END
$$;
REVOKE ALL ON FUNCTION public.register_fiscal_customer(text, text, text, text, text, jsonb, text, smallint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_fiscal_customer(text, text, text, text, text, jsonb, text, smallint, text) TO authenticated;

-- The NF-e recipient built from the customer's profile, or a refusal when
-- something the SEFAZ requires is missing. A missing street number goes as
-- "S/N", as the SEFAZ accepts.
CREATE FUNCTION private.customer_recipient(p_org_id text, p_customer_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_user public.users;
  v_tax jsonb;
  v_address jsonb;
  v_snapshot jsonb;
  v_email text;
BEGIN
  SELECT u.* INTO v_user FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = p_org_id AND c.id = p_customer_id AND c.deactivated_at IS NULL;
  IF v_user.uid IS NULL OR v_user.anonymized_at IS NOT NULL THEN
    RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
  END IF;
  v_tax := coalesce(v_user.tax_identity, '{}'::jsonb);
  v_address := coalesce(v_user.address, '{}'::jsonb);
  v_email := nullif(btrim(coalesce(v_user.email, '')), '');
  v_snapshot := jsonb_build_object(
    'taxId', v_tax ->> 'taxId',
    'name', left(btrim(CASE WHEN v_tax ->> 'kind' = 'company' THEN v_tax ->> 'legalName'
      ELSE v_user.display_name END), 60),
    'stateRegistration', v_tax ->> 'stateRegistration',
    'ieIndicator', coalesce((v_tax ->> 'ieIndicator')::smallint, 9),
    'email', CASE WHEN char_length(v_email) <= 60 THEN v_email END,
    'street', left(btrim(v_address ->> 'street'), 60),
    'number', left(coalesce(nullif(btrim(v_address ->> 'number'), ''), 'S/N'), 60),
    'complement', left(nullif(btrim(v_address ->> 'complement'), ''), 60),
    'district', left(btrim(v_address ->> 'neighborhood'), 60),
    'cityIbgeCode', coalesce(nullif(v_address ->> 'cityIbgeCode', ''),
      private.ibge_city_code(v_address ->> 'state', v_address ->> 'city')),
    'cityName', left(btrim(v_address ->> 'city'), 60),
    'state', upper(btrim(v_address ->> 'state')),
    'postalCode', regexp_replace(coalesce(v_address ->> 'postalCode', ''), '[^0-9]', '', 'g'));
  IF NOT (coalesce(v_snapshot ->> 'taxId', '') ~ '^([0-9]{11}|[0-9]{14})$'
    AND char_length(coalesce(v_snapshot ->> 'name', '')) >= 2
    AND char_length(coalesce(v_snapshot ->> 'street', '')) >= 1
    AND char_length(coalesce(v_snapshot ->> 'district', '')) >= 1
    AND coalesce(v_snapshot ->> 'cityIbgeCode', '') ~ '^[0-9]{7}$'
    AND char_length(coalesce(v_snapshot ->> 'cityName', '')) >= 2
    AND coalesce(v_snapshot ->> 'state', '') ~ '^[A-Z]{2}$'
    AND v_snapshot ->> 'postalCode' ~ '^[0-9]{8}$'
    AND ((v_snapshot ->> 'ieIndicator')::smallint <> 1
      OR coalesce(v_snapshot ->> 'stateRegistration', '') ~ '^[0-9P]{2,14}$')) THEN
    RAISE EXCEPTION 'recipient_incomplete' USING ERRCODE = 'P0001';
  END IF;
  RETURN v_snapshot;
END
$$;
REVOKE ALL ON FUNCTION private.customer_recipient(text, text) FROM PUBLIC, anon, authenticated;

DROP FUNCTION public.nfe_reserve(text, text, text, text, jsonb);

CREATE FUNCTION public.nfe_reserve(p_org_id text, p_order_id text, p_recipient_id text,
  p_returns_document_id text, p_return_items jsonb DEFAULT NULL, p_customer_id text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_order public.orders;
  v_unit public.units;
  v_settings public.unit_nfce_settings;
  v_nfe public.unit_nfe_settings;
  v_recipient public.fiscal_recipients;
  v_customer_id text;
  v_recipient_id text;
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
    v_recipient_id := v_returned.recipient_id;
  ELSIF p_customer_id IS NOT NULL THEN
    v_snapshot := private.customer_recipient(p_org_id, p_customer_id);
    v_customer_id := p_customer_id;
  ELSE
    SELECT * INTO v_recipient FROM public.fiscal_recipients
    WHERE org_id = p_org_id AND id = p_recipient_id;
    IF v_recipient.id IS NULL OR v_recipient.anonymized_at IS NOT NULL THEN
      RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
    END IF;
    v_recipient_id := v_recipient.id;
    v_customer_id := v_recipient.customer_id;
    v_snapshot := jsonb_build_object('taxId', v_recipient.tax_id, 'name', v_recipient.name,
      'stateRegistration', v_recipient.state_registration,
      'ieIndicator', v_recipient.ie_indicator, 'email', v_recipient.email,
      'street', v_recipient.street, 'number', v_recipient.number,
      'complement', v_recipient.complement, 'district', v_recipient.district,
      'cityIbgeCode', v_recipient.city_ibge_code, 'cityName', v_recipient.city_name,
      'state', v_recipient.state, 'postalCode', v_recipient.postal_code);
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
    UPDATE public.nfe_documents SET recipient_id = v_recipient_id, customer_id = v_customer_id,
      recipient = v_snapshot, returned_items = v_lines, updated_at = now()
    WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
  ELSE
    SELECT * INTO v_document FROM public.nfe_documents
    WHERE org_id = p_org_id AND order_id = p_order_id AND status = 'rejected'
      AND purpose = v_purpose AND returns_id IS NOT DISTINCT FROM v_returned.id
      AND environment = v_nfe.environment AND number_burned_at IS NULL
    ORDER BY created_at DESC LIMIT 1;
    IF v_document.id IS NOT NULL THEN
      UPDATE public.nfe_documents SET status = 'pending', recipient_id = v_recipient_id,
        customer_id = v_customer_id, recipient = v_snapshot, returned_items = v_lines, access_key = NULL, xml = NULL,
        status_code = NULL, status_message = NULL, updated_at = now()
      WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
    ELSE
      INSERT INTO public.nfe_documents (org_id, unit_id, order_id, recipient_id, customer_id,
        recipient, purpose, returns_id, returned_items, environment, series, number, created_by)
      VALUES (p_org_id, v_order.unit_id, p_order_id, v_recipient_id, v_customer_id, v_snapshot, v_purpose,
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

REVOKE ALL ON FUNCTION public.nfe_reserve(text, text, text, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfe_reserve(text, text, text, text, jsonb, text) TO authenticated;

-- Addresses saved before carry the IBGE code of their city from now on.
UPDATE public.users SET address = address || jsonb_build_object('cityIbgeCode',
    private.ibge_city_code(address ->> 'state', address ->> 'city'))
WHERE address IS NOT NULL AND nullif(address ->> 'cityIbgeCode', '') IS NULL
  AND private.ibge_city_code(address ->> 'state', address ->> 'city') IS NOT NULL;

-- Every live recipient becomes a customer: the customer with the same tax id
-- when the org has one (its profile is only completed, never overwritten, and
-- left alone when the customer manages it), otherwise a new customer with the
-- recipient's data. The quota trigger is off for this one-time move: these
-- orgs already issue NF-e, which needs a paid plan.
ALTER TABLE public.customers DISABLE TRIGGER customers_free_quota_insert;

DO $$
DECLARE
  r public.fiscal_recipients;
  v_customer text;
  v_user text;
  v_claimed timestamptz;
  v_tax jsonb;
  v_address jsonb;
  v_unit text;
BEGIN
  FOR r IN SELECT * FROM public.fiscal_recipients
    WHERE anonymized_at IS NULL AND customer_id IS NULL ORDER BY created_at
  LOOP
    v_tax := CASE WHEN char_length(r.tax_id) = 14
      THEN jsonb_build_object('kind', 'company', 'taxId', r.tax_id, 'legalName', r.name,
        'tradeName', NULL, 'ieIndicator', r.ie_indicator, 'stateRegistration', r.state_registration)
      ELSE jsonb_build_object('kind', 'individual', 'taxId', r.tax_id,
        'ieIndicator', r.ie_indicator, 'stateRegistration', r.state_registration) END;
    v_address := jsonb_build_object('postalCode', r.postal_code, 'state', r.state,
      'city', r.city_name, 'neighborhood', r.district, 'street', r.street, 'number', r.number,
      'complement', r.complement, 'cityIbgeCode', r.city_ibge_code);
    v_customer := private.org_customer_with_tax_id(r.org_id, r.tax_id, NULL);

    IF v_customer IS NOT NULL THEN
      SELECT c.user_id, u.claimed_at INTO v_user, v_claimed
      FROM public.customers c JOIN public.users u ON u.uid = c.user_id
      WHERE c.org_id = r.org_id AND c.id = v_customer;
      IF v_claimed IS NULL THEN
        UPDATE public.users u SET
          email = coalesce(u.email, r.email),
          tax_identity = CASE WHEN u.tax_identity ->> 'kind' = 'company' THEN u.tax_identity
            ELSE coalesce(u.tax_identity, '{}'::jsonb) || v_tax END,
          address = coalesce(u.address, v_address),
          updated_at = now()
        WHERE u.uid = v_user;
      END IF;
    ELSE
      SELECT d.unit_id INTO v_unit FROM public.nfe_documents d
      WHERE d.org_id = r.org_id AND d.recipient_id = r.id ORDER BY d.created_at DESC LIMIT 1;
      v_user := gen_random_uuid()::text;
      v_customer := gen_random_uuid()::text;
      INSERT INTO public.users (uid, email, display_name, email_verified, mobile, tax_identity,
        address, completion_completed, created_at, updated_at)
      VALUES (v_user, r.email, r.name, false, NULL, v_tax, v_address, false, r.created_at, now());
      INSERT INTO public.customers (org_id, id, user_id, home_unit_id, created_at, updated_at)
      VALUES (r.org_id, v_customer, v_user, v_unit, r.created_at, now());
      INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (v_user, r.org_id, now())
      ON CONFLICT DO NOTHING;
    END IF;

    UPDATE public.fiscal_recipients SET customer_id = v_customer
    WHERE org_id = r.org_id AND id = r.id;
    UPDATE public.nfe_documents SET customer_id = v_customer
    WHERE org_id = r.org_id AND recipient_id = r.id AND customer_id IS NULL;
  END LOOP;
END
$$;

ALTER TABLE public.customers ENABLE TRIGGER customers_free_quota_insert;
