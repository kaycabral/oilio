-- Every catalog item gets a short per-org code (#486). The NFC-e/NF-e item
-- code (cProd) is the SKU when the seller set one, else this code: never the
-- internal id and never the GTIN.

CREATE TABLE private.catalog_item_code_counters (
  org_id text PRIMARY KEY REFERENCES public.orgs (org_id) ON DELETE CASCADE,
  last_number integer NOT NULL CHECK (last_number >= 0)
);

ALTER TABLE public.catalog_items ADD COLUMN code text;

WITH numbered AS (
  SELECT org_id, id, row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS n
  FROM public.catalog_items
)
UPDATE public.catalog_items ci SET code = lpad(numbered.n::text, 6, '0')
FROM numbered
WHERE ci.org_id = numbered.org_id AND ci.id = numbered.id;

INSERT INTO private.catalog_item_code_counters (org_id, last_number)
SELECT org_id, count(*) FROM public.catalog_items GROUP BY org_id;

CREATE FUNCTION private.assign_catalog_item_code()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_number integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.code := OLD.code;
    RETURN NEW;
  END IF;
  INSERT INTO private.catalog_item_code_counters AS c (org_id, last_number)
  VALUES (NEW.org_id, 1)
  ON CONFLICT (org_id) DO UPDATE SET last_number = c.last_number + 1
  RETURNING c.last_number INTO v_number;
  NEW.code := lpad(v_number::text, 6, '0');
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION private.assign_catalog_item_code() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER catalog_items_assign_code
BEFORE INSERT ON public.catalog_items
FOR EACH ROW EXECUTE FUNCTION private.assign_catalog_item_code();

CREATE TRIGGER catalog_items_keep_code
BEFORE UPDATE OF code ON public.catalog_items
FOR EACH ROW EXECUTE FUNCTION private.assign_catalog_item_code();

ALTER TABLE public.catalog_items
  ALTER COLUMN code SET DEFAULT '',
  ALTER COLUMN code SET NOT NULL,
  ADD CONSTRAINT catalog_items_org_code_key UNIQUE (org_id, code),
  ADD CONSTRAINT catalog_items_code_shape CHECK (code ~ '^[0-9]{6,}$');

COMMENT ON COLUMN public.catalog_items.code IS
  'Per-org item code, assigned on insert by catalog_items_assign_code and never changed (the default only satisfies NOT NULL until then). Goes to cProd when the item has no SKU.';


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


CREATE OR REPLACE FUNCTION public.nfe_reserve(p_org_id text, p_order_id text, p_recipient_id text,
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
      'code', ci.code,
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

CREATE OR REPLACE FUNCTION public.erase_owned_org(p_org_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := private.current_uid();
  v_kept_nfce text[];
  v_kept_nfse text[];
  v_kept_nfe text[];
  v_kept_orders text[];
  v_kept_units text[];
BEGIN
  IF NOT private.is_owner(p_org_id) THEN
    RAISE EXCEPTION 'owner required' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.memberships
             WHERE org_id = p_org_id AND user_id <> v_uid AND status = 'active') THEN
    RAISE EXCEPTION 'org_has_members' USING ERRCODE = 'P0001';
  END IF;

  SELECT coalesce(array_agg(id), '{}') INTO v_kept_nfce FROM public.fiscal_documents
    WHERE org_id = p_org_id AND environment = 'production' AND status IN ('authorized', 'cancelled');
  SELECT coalesce(array_agg(id), '{}') INTO v_kept_nfse FROM public.nfse_documents
    WHERE org_id = p_org_id AND environment = 'production' AND status IN ('issued', 'cancelled', 'replaced');
  SELECT coalesce(array_agg(id), '{}') INTO v_kept_nfe FROM public.nfe_documents
    WHERE org_id = p_org_id AND environment = 'production' AND status IN ('authorized', 'cancelled');
  SELECT coalesce(array_agg(DISTINCT order_id), '{}') INTO v_kept_orders FROM (
    SELECT order_id FROM public.fiscal_documents WHERE org_id = p_org_id AND id = ANY (v_kept_nfce)
    UNION SELECT order_id FROM public.nfse_documents WHERE org_id = p_org_id AND id = ANY (v_kept_nfse)
    UNION SELECT order_id FROM public.nfe_documents WHERE org_id = p_org_id AND id = ANY (v_kept_nfe)) kept;
  SELECT coalesce(array_agg(DISTINCT unit_id), '{}') INTO v_kept_units FROM (
    SELECT unit_id FROM public.fiscal_documents WHERE org_id = p_org_id AND id = ANY (v_kept_nfce)
    UNION SELECT unit_id FROM public.nfse_documents WHERE org_id = p_org_id AND id = ANY (v_kept_nfse)
    UNION SELECT unit_id FROM public.nfe_documents WHERE org_id = p_org_id AND id = ANY (v_kept_nfe)
    UNION SELECT unit_id FROM public.fiscal_number_voids
      WHERE org_id = p_org_id AND environment = 'production') kept;

  DELETE FROM public.fiscal_documents WHERE org_id = p_org_id AND id <> ALL (v_kept_nfce);
  DELETE FROM public.fiscal_number_voids WHERE org_id = p_org_id AND environment <> 'production';
  UPDATE public.nfse_documents SET replaces_id = NULL
    WHERE org_id = p_org_id AND id <> ALL (v_kept_nfse);
  DELETE FROM public.nfse_documents WHERE org_id = p_org_id AND id <> ALL (v_kept_nfse);
  UPDATE public.fiscal_documents SET created_by = NULL WHERE org_id = p_org_id;
  UPDATE public.fiscal_number_voids SET created_by = NULL WHERE org_id = p_org_id;
  UPDATE public.nfse_documents SET created_by = NULL WHERE org_id = p_org_id;
  DELETE FROM public.nfe_events WHERE org_id = p_org_id AND document_id <> ALL (v_kept_nfe);
  UPDATE public.nfe_documents SET returns_id = NULL
    WHERE org_id = p_org_id AND (id <> ALL (v_kept_nfe) OR returns_id <> ALL (v_kept_nfe));
  DELETE FROM public.nfe_documents WHERE org_id = p_org_id AND id <> ALL (v_kept_nfe);
  UPDATE public.nfe_documents SET created_by = NULL WHERE org_id = p_org_id;
  UPDATE public.nfe_events SET created_by = NULL WHERE org_id = p_org_id;
  DELETE FROM public.fiscal_recipients r WHERE r.org_id = p_org_id
    AND NOT EXISTS (SELECT 1 FROM public.nfe_documents d WHERE d.org_id = p_org_id AND d.recipient_id = r.id);
  UPDATE public.fiscal_recipients SET tax_id = NULL, name = NULL, state_registration = NULL,
    ie_indicator = 9, email = NULL, street = NULL, number = NULL, complement = NULL,
    district = NULL, city_ibge_code = NULL, city_name = NULL, state = NULL, postal_code = NULL,
    anonymized_at = coalesce(anonymized_at, now()), updated_at = now()
    WHERE org_id = p_org_id;

  DELETE FROM public.commissions WHERE org_id = p_org_id;
  DELETE FROM public.cash_movements WHERE org_id = p_org_id;
  DELETE FROM public.charges WHERE org_id = p_org_id;
  UPDATE public.orders SET customer_id = NULL, appointment_id = NULL
    WHERE org_id = p_org_id AND id = ANY (v_kept_orders);
  DELETE FROM public.orders WHERE org_id = p_org_id AND id <> ALL (v_kept_orders);
  DELETE FROM public.subscriptions WHERE org_id = p_org_id;
  DELETE FROM public.appointments WHERE org_id = p_org_id;
  DELETE FROM public.agenda_blocks WHERE org_id = p_org_id;

  DELETE FROM public.subscription_plans WHERE org_id = p_org_id;
  DELETE FROM public.member_operations WHERE org_id = p_org_id;
  DELETE FROM public.catalog_items WHERE org_id = p_org_id;
  DELETE FROM public.categories WHERE org_id = p_org_id;
  DELETE FROM public.customers WHERE org_id = p_org_id;
  DELETE FROM public.invites WHERE org_id = p_org_id;
  DELETE FROM public.notifications WHERE org_id = p_org_id;
  DELETE FROM public.message_templates WHERE org_id = p_org_id;
  DELETE FROM public.goals WHERE org_id = p_org_id;
  DELETE FROM public.fixed_cost_overrides WHERE org_id = p_org_id;
  DELETE FROM public.fixed_costs WHERE org_id = p_org_id;
  DELETE FROM public.data_imports WHERE org_id = p_org_id;
  DELETE FROM public.client_funnel_events WHERE org_id = p_org_id;
  DELETE FROM public.member_funnel_events WHERE org_id = p_org_id;
  DELETE FROM public.memberships WHERE org_id = p_org_id;
  DELETE FROM public.org_roles WHERE org_id = p_org_id;
  DELETE FROM public.org_links WHERE org_id = p_org_id;
  DELETE FROM public.org_billing WHERE org_id = p_org_id;
  DELETE FROM private.order_number_counters WHERE org_id = p_org_id;
  DELETE FROM private.catalog_item_code_counters WHERE org_id = p_org_id;

  DELETE FROM vault.secrets WHERE id IN (
    SELECT s.certificate_secret_id FROM public.unit_nfce_settings s WHERE s.org_id = p_org_id
    UNION SELECT s.certificate_password_secret_id FROM public.unit_nfce_settings s WHERE s.org_id = p_org_id
    UNION SELECT s.csc_secret_id FROM public.unit_nfce_settings s WHERE s.org_id = p_org_id);
  DELETE FROM public.unit_nfce_settings WHERE org_id = p_org_id;
  DELETE FROM public.unit_nfse_settings WHERE org_id = p_org_id;
  DELETE FROM public.unit_nfe_settings WHERE org_id = p_org_id;
  DELETE FROM public.self_booking_blocked WHERE org_id = p_org_id;
  DELETE FROM public.unit_billing_holds WHERE org_id = p_org_id;
  DELETE FROM public.unit_billing WHERE org_id = p_org_id;
  DELETE FROM public.units WHERE org_id = p_org_id AND id <> ALL (v_kept_units);
  UPDATE public.units SET public_visible = false, archived_at = coalesce(archived_at, now()), updated_at = now()
    WHERE org_id = p_org_id;

  UPDATE public.users SET current_org_id = NULL WHERE current_org_id = p_org_id;

  IF cardinality(v_kept_units) = 0 THEN
    DELETE FROM public.orgs WHERE org_id = p_org_id;
  ELSE
    UPDATE public.orgs SET erased_at = now(), branding = '{}', website = NULL, updated_at = now()
      WHERE org_id = p_org_id;
  END IF;

  RETURN jsonb_build_object('keptFiscalDocuments', cardinality(v_kept_nfce) + cardinality(v_kept_nfse) + cardinality(v_kept_nfe));
END
$$;
